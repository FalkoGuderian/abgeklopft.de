// Startet Scalar (selbst gehostet). Kein CDN, keine Telemetrie, kein Proxy.
Scalar.createApiReference('#app', {
  url: './api/openapi.yaml',
  proxyUrl: '',
  telemetry: false,
  showDeveloperTools: 'never',
  agent: { disabled: true },
  mcp: { disabled: true },
  hideClientButton: false,
  withDefaultFonts: false,
  hideDarkModeToggle: false,
  persistAuth: false,
  servers: [{ url: 'https://abgeklopft-api.falko-guderian.workers.dev', description: 'Live' }]
});
