const { chromium } = require(process.env.PLAYWRIGHT_MODULE);
const launch = chromium.launch.bind(chromium);
chromium.launch = async options => {
  const filtered = (options.args ?? []).filter(value => !value.includes('swiftshader'));
  const browser = await launch({ ...options, args: [...filtered, '--use-gl=angle', '--use-angle=d3d11', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const newPage = browser.newPage.bind(browser);
  browser.newPage = async (...args) => {
    const page = await newPage(...args);
    await page.addInitScript(() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      const debug = gl?.getExtension('WEBGL_debug_renderer_info');
      console.info('ANT021_QA_GPU', debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : 'unavailable');
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    });
    page.on('console', message => {
      if (message.text().startsWith('ANT021_QA_GPU ')) console.info(message.text());
    });
    page.on('requestfailed', request => console.info('ANT021_QA_REQUEST', request.failure()?.errorText, new URL(request.url()).pathname));
    page.on('response', response => {
      if (response.status() >= 400) console.info('ANT021_QA_HTTP', response.status(), new URL(response.url()).pathname);
    });
    const close = browser.close.bind(browser);
    browser.close = async (...args) => {
      if (process.env.ANT021_MOBILE_SCREENSHOT && !page.isClosed()) {
        await page.screenshot({ path: process.env.ANT021_MOBILE_SCREENSHOT, timeout: 5000 }).catch(error => console.warn(error.message));
      }
      return close(...args);
    };
    return page;
  };
  return browser;
};
