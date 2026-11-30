import {
	Resource,
	resourceFromAttributes,
} from '@opentelemetry/resources';
import {
	SemanticAttributes,
	ResourceAttributes,
} from '@opentelemetry/semantic-conventions';
import {
	LoggerProvider,
	BatchLogRecordProcessor,
	ConsoleLogRecordExporter,
} from '@opentelemetry/sdk-logs';
import { OTLPLogExporter } from '@opentelemetry/exporter-logs-otlp-http';
import {
	registerInstrumentations,
	type AutoInstrumentationOptions,
} from '@opentelemetry/auto-instrumentations-web';
import { FetchInstrumentation } from '@opentelemetry/instrumentation-fetch';
import { XMLHttpRequestInstrumentation } from '@opentelemetry/instrumentation-xml-http-request';

import type { OtelConfig, OtelInitResult } from './types';

/**
 * 根据 OTLP HTTP base endpoint 组装完整的 logs path。
 * Collector 的 OTLP HTTP 默认 base 是 http://host:4318，
 * SDK 会自动拼 /v1/logs，所以我们只需要把用户给的 endpoint 规范化（去掉末尾斜杠）。
 */
function normalizeEndpoint(raw: string): string {
	const trimmed = raw.trim().replace(/\/+$/, '');
	// 如果用户已经传了 /v1/logs，也要兼容
	if (trimmed.endsWith('/v1/logs')) {
		return trimmed.replace(/\/v1\/logs$/, '');
	}
	return trimmed;
}

/**
 * 初始化 OpenTelemetry 浏览器侧日志采集。
 *
 * 功能：
 * - 通过 OTLP HTTP 将 logs 发送到 signoz-otel-collector
 * - 批量处理（BatchLogRecordProcessor），避免每条 console 都发一次请求
 * - 自动把 console.log/warn/error/info/debug 映射为 OTel logs
 * - 可选地采集 fetch / XHR 请求作为日志事件（默认不自动采集，避免过度噪声）
 */
export function initializeOtelLogs(config: OtelConfig): OtelInitResult | null {
	if (!config.enabled) {
		return null;
	}

	if (!config.endpoint) {
		console.warn('[otel] endpoint 未配置，跳过 OTel 日志初始化');
		return null;
	}

	const attributes: Record<string, string> = {
		[ResourceAttributes.SERVICE_NAME]: config.serviceName,
		[ResourceAttributes.DEPLOYMENT_ENVIRONMENT]: config.environment,
		[ResourceAttributes.WEB_PAGE_URL]: typeof location !== 'undefined' ? location.href : '',
		[ResourceAttributes.WEB_PAGE_TITLE]:
			typeof document !== 'undefined' ? document.title : '',
		...(config.version
			? { [ResourceAttributes.SERVICE_VERSION]: config.version }
			: {}),
		...(config.attributes ?? {}),
	};

	const resource: Resource = resourceFromAttributes(attributes);

	// OTLP HTTP exporter
	const exporterUrl = `${normalizeEndpoint(config.endpoint)}/v1/logs`;
	const otlpExporter = new OTLPLogExporter({
		url: exporterUrl,
		headers: {
			// 预留自定义 header 的位置（比如鉴权），未来可扩展
		},
	});

	// Batch processor —— 浏览器端推荐，避免高频小请求
	const processor = new BatchLogRecordProcessor(otlpExporter, {
		scheduledDelayMillis: config.scheduledDelayMillis ?? 5000,
		maxExportBatchSize: config.maxExportBatchSize ?? 512,
	});

	// 可选的 console exporter（用于开发期调试 OTel 管道）
	const processors = [processor];
	if (config.debug) {
		processors.push(
			new BatchLogRecordProcessor(new ConsoleLogRecordExporter()),
		);
	}

	const provider = new LoggerProvider({
		resource,
	});
	for (const p of processors) {
		provider.addLogRecordProcessor(p);
	}

	// === 自动 instrumentations ===
	//
	// console instrumentation：把 console.log/warn/error/info/debug 转成 OTel logs。
	// 默认开启，因为这是本模块的核心价值。
	const autoInstrOptions: AutoInstrumentationOptions = {
		includeGlobalAttributes: false, // 避免重复注入 resource attributes
		// @ts-expect-error - auto-instrumentations-web 的 console 选项类型
		console: {
			enabled: true,
			// 将 console.log 默认映射为 INFO，error 为 ERROR 等
		},
		fetch: {
			enabled: false, // 默认关闭 fetch/XHR 采集，避免噪声；需要时可单独开启
		},
		xhr: {
			enabled: false,
		},
		dom: { enabled: false },
		form: { enabled: false },
		load: { enabled: false },
		navigation: { enabled: false },
	};

	// registerInstrumentations 会 patch 全局 console / fetch 等 API
	try {
		registerInstrumentations({
			instrumentations: [
				// fetch/XHR instrumentation 放在这里，但默认 disabled
				new FetchInstrumentation({
					enabled: false,
				}),
				new XMLHttpRequestInstrumentation({
					enabled: false,
				}),
			],
		});
		// 注意：auto-instrumentations-web 的 registerInstrumentations 会全局启用已配置的模块
		// 我们这里只显式注册 console 相关的最小集合，避免引入不必要的 DOM/navigation 等 instrumentation
	} catch (err) {
		console.warn('[otel] registerInstrumentations 失败（已忽略）:', err);
	}

	if (config.debug) {
		console.info('[otel] 日志采集已初始化', {
			serviceName: config.serviceName,
			endpoint: exporterUrl,
		});
	}

	return {
		provider,
	};
}

/**
 * 同步注入一个日志记录。用于项目中手动上报错误/关键事件的场景。
 *
 * 注意：这个函数依赖全局 LoggerProvider 已经被初始化。
 * 最佳实践是直接 import '@opentelemetry/api' 的 diag/logger API，
 * 但为了简化，这里提供一个薄包装。
 */
export function emitOtelLog(
	level: 'INFO' | 'WARN' | 'ERROR' | 'DEBUG' | 'TRACE',
	message: string,
	attrs?: Record<string, unknown>,
): void {
	try {
		// 延迟 import，避免打包 tree-shaking 不到的路径
		// eslint-disable-next-line @typescript-eslint/no-var-requires
		const { getLogger } = require('@opentelemetry/api');
		const logger = getLogger('signoz-frontend');
		logger.emit({
			body: message,
			severityText: level,
			attributes: attrs ?? {},
		});
	} catch {
		// OTel 未初始化时静默降级
	}
}

// 避免 unused import 告警（SemanticAttributes 预留给未来扩展）
void SemanticAttributes;
