import type { Attributes } from '@opentelemetry/api';
import {
	ATTR_EXCEPTION_MESSAGE,
	ATTR_EXCEPTION_STACKTRACE,
	ATTR_EXCEPTION_TYPE,
} from '@opentelemetry/semantic-conventions';
import type { FrontendLogAttributes } from './types';

/** Keeps a single log payload from blowing up an OTLP request. */
const MAX_TEXT_LENGTH = 4096;

export const truncateText = (
	value: string,
	maxLength: number = MAX_TEXT_LENGTH,
): string =>
	value.length > maxLength ? `${value.slice(0, maxLength)}…[truncated]` : value;

/**
 * JSON-stringifies arbitrary values without throwing on cycles, BigInt or
 * values that do not survive `JSON.stringify` (Errors stringify to `{}`).
 */
export const stringifyForLog = (value: unknown): string => {
	if (typeof value === 'string') {
		return value;
	}

	if (value instanceof Error) {
		return value.stack
			? `${value.name}: ${value.message}\n${value.stack}`
			: `${value.name}: ${value.message}`;
	}

	if (value instanceof Date) {
		return value.toISOString();
	}

	const seen = new WeakSet<object>();

	try {
		const serialized = JSON.stringify(value, (_key, nested) => {
			if (typeof nested === 'bigint') {
				return nested.toString();
			}

			if (typeof nested === 'function') {
				return `[Function ${nested.name || 'anonymous'}]`;
			}

			if (typeof nested === 'object' && nested !== null) {
				if (seen.has(nested)) {
					return '[Circular]';
				}

				seen.add(nested);
			}

			return nested;
		});

		return serialized ?? String(value);
	} catch {
		return String(value);
	}
};

const toAttributeValue = (value: unknown): unknown => {
	if (value === undefined) {
		return undefined;
	}

	if (value === null) {
		return 'null';
	}

	switch (typeof value) {
		case 'string':
			return truncateText(value);
		case 'number':
			// `NaN`/`Infinity` are not valid OTLP attributes.
			return Number.isFinite(value) ? value : String(value);
		case 'boolean':
			return value;
		case 'bigint':
			return value.toString();
		default:
			break;
	}

	if (value instanceof Date) {
		return value.toISOString();
	}

	if (Array.isArray(value)) {
		const isPrimitiveArray = value.every(
			(item) =>
				typeof item === 'string' ||
				typeof item === 'number' ||
				typeof item === 'boolean',
		);

		if (isPrimitiveArray) {
			return value.map((item) =>
				typeof item === 'string' ? truncateText(item) : item,
			);
		}
	}

	// Stacks belong in `exception.stacktrace`, not in a generic attribute.
	if (value instanceof Error) {
		return truncateText(`${value.name}: ${value.message}`);
	}

	return truncateText(stringifyForLog(value));
};

/**
 * Converts a loose attribute bag into OTLP-safe attributes.
 *
 * Returns `undefined` when nothing is left so callers can omit the field
 * entirely instead of sending an empty map.
 */
export const serializeAttributes = (
	attributes?: FrontendLogAttributes,
): Attributes | undefined => {
	if (!attributes) {
		return undefined;
	}

	const serialized: Attributes = {};

	Object.entries(attributes).forEach(([key, value]) => {
		const attributeValue = toAttributeValue(value);

		if (attributeValue !== undefined) {
			serialized[key] = attributeValue;
		}
	});

	return Object.keys(serialized).length > 0 ? serialized : undefined;
};

export interface DescribedError {
	name: string;
	message: string;
	stack?: string;
}

/** Normalises anything thrown or rejected into a describable shape. */
export const describeError = (error: unknown): DescribedError => {
	if (error instanceof Error) {
		return {
			name: error.name || 'Error',
			message: error.message || String(error),
			stack: error.stack,
		};
	}

	if (typeof error === 'string') {
		return { name: 'Error', message: error };
	}

	return { name: 'Error', message: stringifyForLog(error) };
};

/** Exception attributes following the OpenTelemetry semantic conventions. */
export const toExceptionAttributes = (
	error: unknown,
): FrontendLogAttributes => {
	const described = describeError(error);

	return {
		[ATTR_EXCEPTION_TYPE]: described.name,
		[ATTR_EXCEPTION_MESSAGE]: described.message,
		...(described.stack ? { [ATTR_EXCEPTION_STACKTRACE]: described.stack } : {}),
	};
};
