// Injected by Vite and esbuild. Never infer the installed client from the server.
declare const __AVALON_VERSION__: string;
export const buildLabel = typeof __AVALON_VERSION__ === 'string' ? 'v' + __AVALON_VERSION__ : '开发版';
export const webVersion = 'Web ' + buildLabel;
