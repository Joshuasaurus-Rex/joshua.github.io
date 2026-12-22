// Zugriff auf die EA-Pro-Clubs-API. Nur vom Server aus verwenden.
const BASIS = process.env.EA_BASIS || 'https://proclubs.ea.com/api/fc/';

const HEADER = {
  accept: 'application/json',
  'accept-language': 'en-US,en;q=0.9',
  'sec-ch-ua': '"Google Chrome";v="141", "Not?A_Brand";v="8", "Chromium";v="141"',
  'sec-fetch-site': 'same-origin',
  'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36',
};

async function abfragen(pfad, parameter) {
  const url = new URL(pfad, BASIS);
  url.search = new URLSearchParams({ platform: 'common-gen5', ...parameter });
  const antwort = await fetch(url, { headers: HEADER, signal: AbortSignal.timeout(15000) });
  if (!antwort.ok) throw new Error('EA antwortet mit HTTP ' + antwort.status);
  return antwort.json();
}

module.exports = {
  HEADER,
  suche: async name => (await abfragen('allTimeLeaderboard/search', { clubName: name })) || [],
  info: async id => ((await abfragen('clubs/info', { clubIds: id })) || {})[id] || null,
  gesamtbilanz: async id => ((await abfragen('clubs/overallStats', { clubIds: id })) || [])[0] || null,
  mitglieder: async id => ((await abfragen('members/stats', { clubId: id })) || {}).members || [],
  spiele: async (id, art = 'friendlyMatch') =>
    (await abfragen('clubs/matches', { clubIds: id, matchType: art, maxResultCount: '10' })) || [],
};
