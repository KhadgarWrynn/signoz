jest.mock('./logger', () => ({
	frontendLogger: {
		debug: jest.fn(),
		info: jest.fn(),
		warn: jest.fn(),
		error: jest.fn(),
		fatal: jest.fn(),
	},
}));

import { frontendLogger } from './logger';
import { installGlobalErrorCapture } from './globalErrorCapture';

const logger = frontendLogger as unknown as { error: jest.Mock };

let uninstall: () => void = () => undefined;

beforeEach(() => {
	uninstall = installGlobalErrorCapture();
});

afterEach(() => {
	uninstall();
	uninstall = () => undefined;
});

describe('installGlobalErrorCapture', () => {
	it('captures uncaught errors with exception and source attributes', () => {
		const error = new Error('boom');

		window.dispatchEvent(
			new ErrorEvent('error', {
				message: 'boom',
				error,
				filename: 'https://app.example.com/static/index.js',
				lineno: 42,
				colno: 7,
			}),
		);

		expect(logger.error).toHaveBeenCalledWith(
			'Uncaught error: boom',
			expect.objectContaining({
				'exception.type': 'Error',
				'exception.message': 'boom',
				'code.file.path': 'https://app.example.com/static/index.js',
				'code.line.number': 42,
				'code.column.number': 7,
				'url.full': window.location.href,
			}),
		);
	});

	it('captures unhandled promise rejections', () => {
		const event = new Event('unhandledrejection');
		Object.defineProperty(event, 'reason', {
			value: new TypeError('nope'),
		});

		window.dispatchEvent(event);

		expect(logger.error).toHaveBeenCalledWith(
			'Unhandled promise rejection: nope',
			expect.objectContaining({
				'exception.type': 'TypeError',
				'exception.message': 'nope',
			}),
		);
	});

	it('ignores resource errors that carry no payload', () => {
		window.dispatchEvent(new ErrorEvent('error', { message: '' }));

		expect(logger.error).not.toHaveBeenCalled();
	});

	it('stops capturing after uninstall', () => {
		uninstall();
		uninstall = () => undefined;

		window.dispatchEvent(new ErrorEvent('error', { message: 'after' }));

		expect(logger.error).not.toHaveBeenCalled();
	});
});
