/**
 * OpenTelemetry 浏览器侧日志采集配置
 */
export interface OtelConfig {
	/** 是否启用 OTel 日志采集，默认 false */
	enabled: boolean;
	/**
	 * OTLP HTTP endpoint（不包含 /v1/logs 后缀）。
	 * 示例: http://signoz-otel-collector:4318
	 */
	endpoint: string;
	/** 服务名，标识当前前端服务 */
	serviceName: string;
	/** 环境标识（production / development 等） */
	environment: string;
	/** 版本号 */
	version?: string;
	/** 附加的自定义 attributes */
	attributes?: Record<string, string>;
	/** 批量发送间隔（毫秒），默认 5000 */
	scheduledDelayMillis?: number;
	/** 批量队列最大日志数，默认 512 */
	maxExportBatchSize?: number;
	/** console 输出调试日志（仅 dev 或显式开启时） */
	debug?: boolean;
}

export interface OtelInitResult {
	/** 用于 shutdown/flush 的 logger provider */
	provider: {
		shutdown: () => Promise<void>;
		forceFlush?: () => Promise<void>;
	};
}
