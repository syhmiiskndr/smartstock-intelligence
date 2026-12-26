/* Keeps other screens of the same company current: a device that saves something sends an empty "changed" ping,
   the others reload from the database. No data travels in the ping. */

/* database functions that are called to load a screen; pinging on these would loop forever */
const READS = /\/rpc\/(refresh_alerts|generate_forecasts|generate_tasks|daily_metrics|forecast_history|audit_feed)\b/;
export const changesData = (method, url) => !/^(GET|HEAD|OPTIONS)$/i.test(method || 'GET') && url.includes('/rest/v1/') && !READS.test(url);

/* chan = { on, send, close } (see realtimeChannel); several pings close together reload once */
export function liveSync(chan, onChange, delay = 600) {
  let t = null;
  chan.on('changed', () => { clearTimeout(t); t = setTimeout(onChange, delay); });
  return { ping: () => chan.send('changed', {}), close: () => { clearTimeout(t); chan.close(); } };
}

/* has a newer version been deployed than the script this page is running? */
export const newerBuild = (html, running) => {
  const m = html.match(/src="(\/assets\/index-[^"]+\.js)"/);
  return !!(m && running && m[1] !== running);
};
