import {
	ATTR_CODE_COLUMN_NUMBER,
	ATTR_CODE_FILE_PATH,
	ATTR_CODE_LINE_NUMBER,
	ATTR_URL_FULL,
} from '@opentelemetry/semantic-conventions';
import { frontendLogger } from './logger';
import { describeError, toExceptionAttributes } from './serialize';

const getPageUrl = (): string =>
	typeof window === 'undefined' ? '' : window.location.href;

/**
 * Ships uncaught errors and unhandled promise rejections as log records so
 * they show up in SigNoz Logs next to everything else the frontend emits.
 *
 * Returns an uninstall function.
 */
export const installGlobalErrorCapture = (): (() => void) => {
	if (typeof window === 'undefined') {
		return () => undefined;
	}

	const handleError = (event: ErrorEvent): void => {
		// Resource load failures (e.g. a missing image) surface as error events
		// without any error payload; they are not app errors.
		if (!event.error && !event.message) {
			return;
		}

		frontendLogger.error(`Uncaught error: ${event.message}`, {
			...toExceptionAttributes(event.error ?? event.message),
			[ATTR_URL_FULL]: getPageUrl(),
			...(event.filename
				? {
						[ATTR_CODE_FILE_PATH]: event.filename,
						[ATTR_CODE_LINE_NUMBER]: event.lineno,
						[ATTR_CODE_COLUMN_NUMBER]: event.colno,
					}
				: {}),
		});
	};

	const handleUnhandledRejection = (event: PromiseRejectionEvent): void => {
		const described = describeError(event.reason);

		frontendLogger.error(`Unhandled promise rejection: ${described.message}`, {
			...toExceptionAttributes(event.reason),
			[ATTR_URL_FULL]: getPageUrl(),
		});
	};

	window.addEventListener('error', handleError);
	window.addEventListener('unhandledrejection', handleUnhandledRejection);

	return () => {
		window.removeEventListener('error', handleError);
		window.removeEventListener('unhandledrejection', handleUnhandledRejection);
	};
};
