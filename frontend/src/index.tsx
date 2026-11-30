import { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient } from 'react-query';
import AppProviders from 'app/AppProviders';
import { AppRouterProvider } from 'app/AppRouterProvider';
import { createAppRouter } from 'app/createAppRouter';
import AppRoutes from 'AppRoutes';
import { AxiosError } from 'axios';
import { IS_DEV } from 'lib/env';
import { configureOverlayScrollbars } from 'lib/configureOverlayScrollbars';
import { initializeOtelLogs } from 'lib/otel/initialize';
import { NuqsAdapter } from 'nuqs/adapters/react-router/v7';
import { AppProvider } from 'providers/App/App';
import store from 'store';
import APIError from 'types/api/error';
import { installTranslationResilience } from 'translation-resilience';

import 'lib/monaco/loader';

import './ReactI18';

import 'styles.scss';

// === OpenTelemetry 浏览器侧日志采集 ===
// 必须在尽可能早的位置初始化，这样才能 patch 住 console API。
// 若 OTel 未启用或初始化失败，静默降级，不影响主流程。
try {
	initializeOtelLogs({
		enabled: process.env.OTEL_ENABLED === 'true',
		endpoint: process.env.OTEL_EXPORTER_OTLP_ENDPOINT || '',
		serviceName: process.env.OTEL_SERVICE_NAME || 'signoz-web',
		environment: process.env.ENVIRONMENT || (IS_DEV ? 'development' : 'production'),
		version: process.env.VERSION,
		debug: IS_DEV,
	});
} catch (err) {
	console.warn('[otel] 初始化失败（已忽略）:', err);
}

installTranslationResilience();
configureOverlayScrollbars();

const queryClient = new QueryClient({
	defaultOptions: {
		queries: {
			refetchOnWindowFocus: false,
			retry(failureCount, error): boolean {
				if (
					// in case of manually throwing errors please make sure to send error.response.status
					(error instanceof AxiosError &&
						error.response?.status &&
						error.response?.status >= 400 &&
						error.response?.status <= 499) ||
					(error instanceof APIError &&
						error.getHttpStatusCode() >= 400 &&
						error.getHttpStatusCode() <= 499)
				) {
					return false;
				}
				return failureCount < 2;
			},
		},
	},
});

const searchParams = (children: ReactNode): ReactNode => (
	<NuqsAdapter>{children}</NuqsAdapter>
);

const appContext = (children: ReactNode): ReactNode => (
	<AppProvider>{children}</AppProvider>
);

const container = document.getElementById('root');

if (container) {
	const root = createRoot(container);
	const router = createAppRouter(
		<AppProviders
			store={store}
			queryClient={queryClient}
			appContext={appContext}
			searchParams={searchParams}
		>
			<AppRoutes />
		</AppProviders>,
	);

	root.render(<AppRouterProvider router={router} />);
}
