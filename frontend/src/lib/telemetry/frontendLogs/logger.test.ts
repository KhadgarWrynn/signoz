import { logs, SeverityNumber, type Logger } from '@opentelemetry/api';
import { frontendLogger } from './logger';

const emit = jest.fn();

beforeAll(() => {
	jest.spyOn(logs, 'getLogger').mockReturnValue({ emit } as unknown as Logger);
});

beforeEach(() => {
	emit.mockClear();
});

describe('frontendLogger', () => {
	it('emits an OTLP log record with severity and body', () => {
		frontendLogger.info('dashboard loaded', { dashboardId: 'abc' });

		expect(emit).toHaveBeenCalledTimes(1);
		expect(emit).toHaveBeenCalledWith({
			severityNumber: SeverityNumber.INFO,
			severityText: 'INFO',
			body: 'dashboard loaded',
			attributes: { dashboardId: 'abc' },
		});
	});

	it('maps every level onto its severity', () => {
		frontendLogger.debug('d');
		frontendLogger.info('i');
		frontendLogger.warn('w');
		frontendLogger.error('e');
		frontendLogger.fatal('f');

		expect(emit.mock.calls.map(([record]) => record.severityText)).toStrictEqual([
			'DEBUG',
			'INFO',
			'WARN',
			'ERROR',
			'FATAL',
		]);
		expect(
			emit.mock.calls.map(([record]) => record.severityNumber),
		).toStrictEqual([
			SeverityNumber.DEBUG,
			SeverityNumber.INFO,
			SeverityNumber.WARN,
			SeverityNumber.ERROR,
			SeverityNumber.FATAL,
		]);
	});

	it('omits attributes when none are supplied', () => {
		frontendLogger.warn('no context');

		expect(emit).toHaveBeenCalledWith(
			expect.objectContaining({ attributes: undefined }),
		);
	});

	it('serializes nested attribute values', () => {
		frontendLogger.error('request failed', {
			status: 500,
			request: { path: '/api/v1/dashboards' },
		});

		expect(emit).toHaveBeenCalledWith(
			expect.objectContaining({
				attributes: {
					status: 500,
					request: '{"path":"/api/v1/dashboards"}',
				},
			}),
		);
	});

	it('never throws when the logger itself fails', () => {
		emit.mockImplementationOnce(() => {
			throw new Error('exporter exploded');
		});

		expect(() => frontendLogger.error('still safe')).not.toThrow();
	});
});
