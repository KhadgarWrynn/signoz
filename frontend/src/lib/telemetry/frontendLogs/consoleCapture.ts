import { frontendLogger } from './logger';
import {
	stringifyForLog,
	toExceptionAttributes,
	truncateText,
} from './serialize';
import type {
	ConsoleCaptureMode,
	FrontendLogAttributes,
	FrontendLogLevel,
} from './types';

type CapturedConsoleMethod = 'debug' | 'log' | 'info' | 'warn' | 'error';

const METHODS_BY_MODE: Record<
	Exclude<ConsoleCaptureMode, 'off'>,
	CapturedConsoleMethod[]
> = {
	warn: ['warn', 'error'],
	all: ['debug', 'log', 'info', 'warn', 'error'],
};

const LEVEL_BY_METHOD: Record<CapturedConsoleMethod, FrontendLogLevel> = {
	debug: 'debug',
	log: 'info',
	info: 'info',
	warn: 'warn',
	error: 'error',
};

/** Collapses repeated messages so an error loop cannot flood the collector. */
const DEDUPE_WINDOW_MS = 5000;
/** Hard budget per window, a second line of defence against log storms. */
const MAX_RECORDS_PER_WINDOW = 25;
const MAX_TRACKED_MESSAGES = 200;

let installed = false;
let windowStartedAt = 0;
let recordsInWindow = 0;
let recentMessages = new Map<string, number>();

const resetBudget = (): void => {
	windowStartedAt = 0;
	recordsInWindow = 0;
	recentMessages = new Map<string, number>();
};

const takeRecordSlot = (level: FrontendLogLevel, message: string): boolean => {
	const now = Date.now();

	if (now - windowStartedAt > DEDUPE_WINDOW_MS) {
		windowStartedAt = now;
		recordsInWindow = 0;
	}

	const key = `${level}:${message}`;
	const lastSeenAt = recentMessages.get(key);

	if (lastSeenAt !== undefined && now - lastSeenAt <= DEDUPE_WINDOW_MS) {
		return false;
	}

	if (recordsInWindow >= MAX_RECORDS_PER_WINDOW) {
		return false;
	}

	recentMessages.forEach((seenAt, trackedKey) => {
		if (now - seenAt > DEDUPE_WINDOW_MS) {
			recentMessages.delete(trackedKey);
		}
	});

	if (recentMessages.size >= MAX_TRACKED_MESSAGES) {
		recentMessages.clear();
	}

	recentMessages.set(key, now);
	recordsInWindow += 1;

	return true;
};

const formatConsoleArgs = (args: unknown[]): string =>
	truncateText(args.map((arg) => stringifyForLog(arg)).join(' '));

const getErrorAttributes = (
	args: unknown[],
): FrontendLogAttributes | undefined => {
	const error = args.find((arg): arg is Error => arg instanceof Error);

	return error ? toExceptionAttributes(error) : undefined;
};

/**
 * Mirrors `console` output into the OTLP pipeline.
 *
 * The original method is always called first so devtools keep working, and the
 * bridge stays a no-op when frontend log shipping is disabled (the logger then
 * resolves to the API no-op provider).
 *
 * Returns an uninstall function that restores the original console methods.
 */
export const installConsoleCapture = (
	mode: ConsoleCaptureMode,
): (() => void) => {
	if (mode === 'off' || installed || typeof console === 'undefined') {
		return () => undefined;
	}

	const methods = METHODS_BY_MODE[mode];
	const originals = new Map<
		CapturedConsoleMethod,
		Console[CapturedConsoleMethod]
	>();

	methods.forEach((method) => {
		const original = console[method];
		originals.set(method, original);

		console[method] = ((...args: unknown[]): void => {
			original.apply(console, args);

			const level = LEVEL_BY_METHOD[method];
			const message = formatConsoleArgs(args);

			if (!message || !takeRecordSlot(level, message)) {
				return;
			}

			frontendLogger[level](message, getErrorAttributes(args));
		}) as Console[CapturedConsoleMethod];
	});

	installed = true;

	return () => {
		originals.forEach((original, method) => {
			console[method] = original;
		});
		installed = false;
		resetBudget();
	};
};
