import {
	describeError,
	serializeAttributes,
	stringifyForLog,
	toExceptionAttributes,
	truncateText,
} from './serialize';

describe('truncateText', () => {
	it('keeps short strings untouched', () => {
		expect(truncateText('short', 10)).toBe('short');
	});

	it('marks strings that exceed the limit', () => {
		expect(truncateText('abcdef', 3)).toBe('abc…[truncated]');
	});
});

describe('stringifyForLog', () => {
	it('returns strings as is', () => {
		expect(stringifyForLog('plain')).toBe('plain');
	});

	it('serializes plain objects', () => {
		expect(stringifyForLog({ a: 1, b: 'two' })).toBe('{"a":1,"b":"two"}');
	});

	it('serializes errors with their stack', () => {
		const error = new Error('boom');

		expect(stringifyForLog(error)).toContain('Error: boom');
	});

	it('serializes dates as ISO strings', () => {
		expect(stringifyForLog(new Date('2026-01-02T03:04:05.000Z'))).toBe(
			'2026-01-02T03:04:05.000Z',
		);
	});

	it('survives circular references', () => {
		const circular: Record<string, unknown> = { name: 'root' };
		circular.self = circular;

		expect(stringifyForLog(circular)).toBe('{"name":"root","self":"[Circular]"}');
	});

	it('serializes bigints and functions', () => {
		expect(stringifyForLog({ id: BigInt(7), fn: () => undefined })).toBe(
			'{"id":"7","fn":"[Function fn]"}',
		);
	});

	it('falls back to String for unserializable values', () => {
		expect(stringifyForLog(undefined)).toBe('undefined');
	});
});

describe('serializeAttributes', () => {
	it('returns undefined for missing or empty input', () => {
		expect(serializeAttributes(undefined)).toBeUndefined();
		expect(serializeAttributes({})).toBeUndefined();
	});

	it('keeps primitive attribute values', () => {
		expect(
			serializeAttributes({ count: 3, ok: true, name: 'signoz', ratio: 0.5 }),
		).toStrictEqual({ count: 3, ok: true, name: 'signoz', ratio: 0.5 });
	});

	it('drops undefined values but keeps the rest', () => {
		expect(serializeAttributes({ a: undefined, b: 'kept' })).toStrictEqual({
			b: 'kept',
		});
	});

	it('stringifies null and non-finite numbers', () => {
		expect(serializeAttributes({ nil: null, nan: NaN })).toStrictEqual({
			nil: 'null',
			nan: 'NaN',
		});
	});

	it('keeps homogeneous primitive arrays', () => {
		expect(serializeAttributes({ tags: ['a', 'b'], ids: [1, 2] })).toStrictEqual({
			tags: ['a', 'b'],
			ids: [1, 2],
		});
	});

	it('stringifies mixed arrays and objects', () => {
		expect(
			serializeAttributes({ mixed: ['a', { b: 1 }], nested: { c: 1 } }),
		).toStrictEqual({
			mixed: '["a",{"b":1}]',
			nested: '{"c":1}',
		});
	});

	it('serializes dates, errors and bigints as strings', () => {
		const attributes = serializeAttributes({
			when: new Date('2026-01-02T03:04:05.000Z'),
			error: new TypeError('bad input'),
			big: BigInt(9),
		});

		expect(attributes).toStrictEqual({
			when: '2026-01-02T03:04:05.000Z',
			error: 'TypeError: bad input',
			big: '9',
		});
	});
});

describe('describeError', () => {
	it('describes Error instances', () => {
		const described = describeError(new TypeError('bad input'));

		expect(described.name).toBe('TypeError');
		expect(described.message).toBe('bad input');
		expect(described.stack).toContain('TypeError');
	});

	it('describes thrown strings', () => {
		expect(describeError('nope')).toStrictEqual({
			name: 'Error',
			message: 'nope',
		});
	});

	it('describes arbitrary thrown values', () => {
		expect(describeError({ code: 500 })).toStrictEqual({
			name: 'Error',
			message: '{"code":500}',
		});
	});
});

describe('toExceptionAttributes', () => {
	it('maps an error onto the OpenTelemetry exception attributes', () => {
		const attributes = toExceptionAttributes(new Error('boom'));

		expect(attributes).toMatchObject({
			'exception.type': 'Error',
			'exception.message': 'boom',
		});
		expect(attributes['exception.stacktrace']).toContain('Error: boom');
	});
});
