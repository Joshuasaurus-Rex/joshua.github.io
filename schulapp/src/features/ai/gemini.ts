/** Gemini-Anbindung (direkt aus dem Browser, eigener API-Key – bleibt nur auf diesem Gerät). */
const K = 'ai.key', M = 'ai.model';
export const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
export const getAi = () => ({ key: localStorage.getItem(K) ?? '', model: localStorage.getItem(M) || DEFAULT_MODEL });
export const setAi = (key: string, model: string) => { localStorage.setItem(K, key.trim()); localStorage.setItem(M, model.trim() || DEFAULT_MODEL); };

export const MODES = {
  check: 'Prüfe meine Antworten. Das können Rechenaufgaben, Lückentexte, Ankreuzaufgaben, Zuordnungen, Kurzantworten oder Tabellen sein. Antworte SEHR KURZ, pro Aufgabe genau eine Zeile (bei Lückentext/Zuordnung/Tabellen: pro Lücke bzw. Zeile, nummeriert wie auf dem Blatt). Richtig: „Aufgabe 1: ✅“. Falsch: „Aufgabe 2: ❌ – Ich lese: <meine Antwort, genau wie geschrieben>; richtig wäre: <deine Antwort>“. Ist dir meine Handschrift nicht sicher lesbar, schreibe „Aufgabe 3: ❓ – ich kann <was> nicht sicher lesen“ statt zu raten. Löse jede Aufgabe selbst, vergleiche dann Wort für Wort bzw. Zahl für Zahl meine gelesene Antwort mit deiner Lösung: Sind sie gleich, ist es IMMER ✅ (niemals ❌ mit gleichen Werten). Nenne ❌ nur, wenn meine Antwort inhaltlich wirklich abweicht (bei Zahlen zählt Rundung im Rahmen der Aufgabe nicht als Fehler; bei Wörtern sind gleichwertige Formulierungen und kleine Schreibfehler okay, sofern der Fachbegriff stimmt). Offene Fragen ohne eindeutige Lösung: schreibe „Aufgabe 4: ➖ – offene Frage, nicht bewertbar“ oder bewerte nur, ob die Antwort fachlich stimmt. Kein Lob, keine Einleitung, kein Fazit, keine Hinweise zur Form. Wenn alles stimmt, schreibe nur „Alles richtig ✅“.',
  solution: 'Prüfe die Aufgaben und Ergebnisse auf dieser Seite und zeige bei Fehlern den korrekten Lösungsweg Schritt für Schritt.',
  feedback: 'Gib Feedback zu dem Text auf dieser Seite: Inhalt, Verständlichkeit, Rechtschreibung und Fachbegriffe. Nenne konkrete Verbesserungen.',
  explain: 'Erkläre die Inhalte dieser Seite einfach und verständlich, so dass man sie fürs Lernen nutzen kann. Fasse am Ende die wichtigsten Punkte in Stichpunkten zusammen.',
} as const;
export type Mode = keyof typeof MODES;

/** Aufgabenart: steuert, nach welchen Regeln bewertet wird */
export const KINDS = {
  auto: { label: '🔎 Automatisch', text: 'Erkenne die Aufgabenart bei jeder Aufgabe selbst (Rechnen, Lückentext, Kurzantwort, Sprachaufgabe, Ankreuzen, Zuordnen …) und bewerte jeweils nach den passenden Regeln.' },
  math: { label: '🧮 Rechnen / Physik', text: 'Es sind Rechenaufgaben (Mathe, Physik, Technik, Wirtschaft). Zahlen und Einheiten genau prüfen; Rundung im Rahmen der Aufgabe ist kein Fehler. Rechne jede Aufgabe selbst nach.' },
  gaps: { label: '✏ Lücken / Antworten', text: 'Es sind Lückentexte, Kurzantworten, Ankreuz- oder Zuordnungsaufgaben. Bewerte pro Lücke bzw. Antwort. Fachlich gleichwertige Antworten und kleine Schreibfehler sind okay, solange der Fachbegriff stimmt.' },
  lang: { label: '🌍 Sprachen / Sätze', text: 'Es sind Sprachaufgaben (Englisch, Deutsch o. ä.: Übersetzen, Sätze bilden, Grammatik, Vokabeln). Es gibt oft MEHRERE richtige Formulierungen: Ein Satz ist ✅, wenn er grammatisch, orthografisch und inhaltlich korrekt ist – auch wenn er anders lautet als deine eigene Lösung. ❌ nur bei Grammatik-, Rechtschreib-, Vokabel- oder Inhaltsfehlern. Bei ❌: „Satz 2: ❌ – Ich lese: „<mein Satz>“; besser: „<korrigierter Satz>“ (Grund in wenigen Wörtern, z. B. Zeitform, Wortstellung, falsches Wort)“. Stilistische Alternativen nur erwähnen, wenn danach gefragt wird.' },
  text: { label: '📝 Text / Aufsatz', text: 'Es ist ein zusammenhängender Text (Aufsatz, Bericht, Erörterung, Zusammenfassung). Gib kurzes, konkretes Feedback: Inhalt, Aufbau, Sprache, Rechtschreibung/Grammatik – jeweils nur die 3 wichtigsten Punkte, mit Beispielstelle. Kein ✅/❌ pro Aufgabe nötig.' },
} as const;
export type Kind = keyof typeof KINDS;

const SYSTEM = 'Du bist ein geduldiger Nachhilfelehrer für eine Schülerin oder einen Schüler in Schule bzw. Ausbildung (Deutschland). Antworte auf Deutsch, so kurz wie möglich und ohne Floskeln, ohne Markdown-Tabellen; Formeln als normaler Text. Das Bild ist eine Seite aus einem digitalen Heft (Handschrift und/oder Druck). Wenn du etwas nicht sicher lesen kannst, sage das ausdrücklich, statt zu raten.';

/** Korrigiert Widersprüche der KI: steht bei ❌ „Ich lese: A; richtig wäre: B“ und A = B (auch als Zahl/Bruch), ist es ✅. */
const nums = (t: string) => [...t.replace(/,/g, '.').matchAll(/(-?\d+(?:\.\d+)?)(?:\s*\/\s*(\d+(?:\.\d+)?))?/g)].map(m => (m[2] ? +m[1] / +m[2] : +m[1]));
const tail = (t: string) => t.replace(/\(.*?\)/g, '').split('=').pop()!.replace(/[\s.;]+$/g, '').replace(/\s+/g, '').toLowerCase();
export function fixVerdicts(text: string): string {
  return text.split('\n').map(l => {
    const m = l.match(/^(.*?):?\s*❌\s*[–-]\s*Ich lese:?\s*(.*?);\s*richtig wäre:?\s*(.*)$/i); if (!m) return l;
    const a = tail(m[2]).replace(/,/g, '.'), b = tail(m[3].replace(/\s*\((?:oder )?ca\..*$/i, '')).replace(/,/g, '.');
    const na = nums(tail(m[2])), nb = nums(m[3].split('=').pop()!);
    const same = a === b || (na.length === 1 && nb.some(x => Math.abs(x - na[0]) <= 0.005 * Math.max(1, Math.abs(x))));
    return same ? `${m[1]}: ✅` : l;
  }).join('\n');
}

export async function askGemini(images: string[], prompt: string, signal?: AbortSignal, onText?: (t: string) => void, onRetry?: (sec: number, n: number) => void): Promise<string> {
  const { key, model } = getAi();
  if (!key) throw new Error('Kein API-Key eingetragen.');
  let r: Response;
  for (let attempt = 0; ; attempt++) {
    try {
      r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`, {
        method: 'POST', signal,
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEM }] },
          generationConfig: { temperature: 0.2 },
          contents: [{ role: 'user', parts: [...images.map(data => ({ inlineData: { mimeType: 'image/jpeg', data } })), { text: prompt }] }],
        }),
      });
    } catch (e) { if ((e as Error).name === 'AbortError') throw e; throw new Error('Keine Verbindung (offline?).'); }
    // „Modell überlastet / sehr gefragt" (503) → automatisch erneut versuchen
    if ((r.status === 503 || r.status === 500) && attempt < 3) {
      const wait = [3, 6, 12][attempt]; onRetry?.(wait, attempt + 1);
      await new Promise<void>((res, rej) => { const t = setTimeout(res, wait * 1000); signal?.addEventListener('abort', () => { clearTimeout(t); rej(new DOMException('abort', 'AbortError')); }, { once: true }); });
      continue;
    }
    break;
  }
  if (!r.ok) {
    let m = ''; try { m = (await r.json()).error?.message ?? ''; } catch { /* ignore */ }
    if (r.status === 503) m = 'Das Modell ist gerade überlastet (sehr gefragt). Später nochmal versuchen oder ein anderes Modell wählen. ' + m;
    else if (r.status === 404) m = `Modell „${model}“ nicht gefunden. Trage unter „Einstellungen“ ein aktuelles Gemini-Modell ein. (${m})`;
    else if (r.status === 429) m = 'Tageslimit/Rate-Limit erreicht. Später nochmal versuchen. ' + m;
    else if (r.status === 400 && /API key/i.test(m)) m = 'API-Key ungültig. ' + m;
    throw new Error(m || `Fehler ${r.status}`);
  }
  // Server-Sent Events: Antwort erscheint, sobald Teile eintreffen
  const reader = r.body!.getReader(), dec = new TextDecoder();
  let buf = '', text = '', block = '';
  const eat = (line: string) => {
    if (!line.startsWith('data:')) return;
    try {
      const j = JSON.parse(line.slice(5));
      if (j.promptFeedback?.blockReason) block = j.promptFeedback.blockReason;
      for (const part of j.candidates?.[0]?.content?.parts ?? []) if (part.text && !part.thought) { text += part.text; onText?.(fixVerdicts(text)); }
    } catch { /* unvollständige Zeile */ }
  };
  for (;;) {
    const { done, value } = await reader.read(); if (done) break;
    buf += dec.decode(value, { stream: true });
    let i; while ((i = buf.indexOf('\n')) >= 0) { eat(buf.slice(0, i).trim()); buf = buf.slice(i + 1); }
  }
  eat(buf.trim());
  text = fixVerdicts(text.trim());
  if (!text) throw new Error(block ? `Von der KI blockiert (${block}).` : 'Leere Antwort.');
  return text;
}

/** Verfügbare Modelle des Keys (nur solche, die Bilder + Text verarbeiten können), Pro-Modelle zuerst. */
export async function listModels(key: string): Promise<string[]> {
  let r: Response;
  try { r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': key.trim() } }); }
  catch { throw new Error('Keine Verbindung (offline?).'); }
  if (!r.ok) { let m = ''; try { m = (await r.json()).error?.message ?? ''; } catch { /* ignore */ } throw new Error(m || `Fehler ${r.status}`); }
  const j = await r.json() as { models?: { name: string; supportedGenerationMethods?: string[] }[] };
  const names = (j.models ?? []).filter(m => m.supportedGenerationMethods?.includes('generateContent'))
    .map(m => m.name.replace(/^models\//, '')).filter(n => /^gemini-/.test(n) && !/(embed|image|tts|audio|live|robotics|computer)/.test(n));
  return names.sort((a, b) => Number(/pro/.test(b)) - Number(/pro/.test(a)) || b.localeCompare(a));
}
