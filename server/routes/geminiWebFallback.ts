function decodeXmlEntities(str: string): string {
  return str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function fetchLiveWebSearchFallback(
  query: string,
  lat = 31.1953,
  lng = 31.5212,
  timeZone = 'UTC'
): Promise<{ contextText: string; sources: Array<{ title: string; uri: string }> }> {
  const sources: Array<{ title: string; uri: string }> = [];
  const snippets: string[] = [];

  const wantsWeather = /(طقس|حرارة|جو|مطر|رطوبة|رياح|weather|temp)/i.test(query);
  const wantsPrayer = /(مواقيت|صلاة|أذان|اذان|الفجر|الظهر|العصر|المغرب|العشاء|prayer)/i.test(query);

  const tasks: Array<Promise<void>> = [];

  if (wantsWeather) {
    tasks.push(
      fetch(
        `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=temperature_2m,relative_humidity_2m,apparent_temperature,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=${encodeURIComponent(timeZone)}&forecast_days=2`,
        { signal: AbortSignal.timeout(4000) }
      )
        .then((r) => (r.ok ? r.json() : null))
        .then((w) => {
          if (!w?.current) return;
          snippets.push(
            `بيانات الطقس الحية الآن (Open-Meteo): الحرارة الحالية ${w.current.temperature_2m}°C (المحسوسة ${w.current.apparent_temperature}°C)، الرطوبة ${w.current.relative_humidity_2m}%، الرياح ${w.current.wind_speed_10m} كم/س، العظمى اليوم ${w.daily?.temperature_2m_max?.[0]}°C والصغرى ${w.daily?.temperature_2m_min?.[0]}°C، احتمال المطر ${w.daily?.precipitation_probability_max?.[0] ?? 0}%.`
          );
          sources.push({
            title: 'Open-Meteo — بيانات الطقس الحية',
            uri: `https://open-meteo.com/`,
          });
        })
        .catch(() => {})
    );
  }

  if (wantsPrayer) {
    tasks.push(
      fetch(
        `https://api.aladhan.com/v1/timings?latitude=${lat}&longitude=${lng}&method=5`,
        { signal: AbortSignal.timeout(4000) }
      )
        .then((r) => (r.ok ? r.json() : null))
        .then((p) => {
          const t = p?.data?.timings;
          if (!t) return;
          snippets.push(
            `مواقيت الصلاة الحية اليوم وفق الهيئة المصرية العامة للمساحة (Aladhan): الفجر ${t.Fajr}، الشروق ${t.Sunrise}، الظهر ${t.Dhuhr}، العصر ${t.Asr}، المغرب ${t.Maghrib}، العشاء ${t.Isha} (حوّلها إلى نظام 12 ساعة ص/م في ردك).`
          );
          sources.push({
            title: 'Aladhan — الهيئة المصرية للمساحة',
            uri: 'https://aladhan.com/',
          });
        })
        .catch(() => {})
    );
  }

  // Arabic Wikipedia live search + snippet
  tasks.push(
    fetch(
      `https://ar.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&format=json&srlimit=3`,
      {
        headers: { 'User-Agent': 'DayRhythmApp/1.0' },
        signal: AbortSignal.timeout(4000),
      }
    )
      .then((r) => (r.ok ? r.json() : null))
      .then((wiki) => {
        const hits = (wiki?.query?.search ?? []) as Array<{ title?: string; snippet?: string }>;
        for (const h of hits.slice(0, 3)) {
          if (!h.title) continue;
          const cleanSnip = decodeXmlEntities(h.snippet ?? '');
          snippets.push(`ويكيبيديا (${h.title}): ${cleanSnip}`);
          sources.push({
            title: `ويكيبيديا — ${h.title}`,
            uri: `https://ar.wikipedia.org/wiki/${encodeURIComponent(h.title.replace(/\s+/g, '_'))}`,
          });
        }
      })
      .catch(() => {})
  );

  // Google News Arabic live RSS search
  tasks.push(
    fetch(
      `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=ar&gl=EG&ceid=EG:ar`,
      {
        headers: { 'User-Agent': 'DayRhythmApp/1.0' },
        signal: AbortSignal.timeout(4000),
      }
    )
      .then((r) => (r.ok ? r.text() : ''))
      .then((xml) => {
        if (!xml) return;
        const items = xml.match(/<item>[\s\S]*?<\/item>/g) ?? [];
        for (const rawItem of items.slice(0, 4)) {
          const title = decodeXmlEntities(rawItem.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? '');
          const link = decodeXmlEntities(rawItem.match(/<link>([\s\S]*?)<\/link>/)?.[1] ?? '');
          const pubDate = decodeXmlEntities(rawItem.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1] ?? '');
          if (!title || !link) continue;
          snippets.push(`خبر/مقال (${pubDate}): ${title}`);
          sources.push({ title: title.slice(0, 90), uri: link });
        }
      })
      .catch(() => {})
  );

  await Promise.allSettled(tasks);

  return {
    contextText: snippets.join('\n'),
    sources: sources.slice(0, 6),
  };
}
