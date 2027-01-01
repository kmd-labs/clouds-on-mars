#!/usr/bin/env node
/**
 * Writes the first picture into src/index.html: the background, the introduction's title where it will be and the
 * KMD loading sign, all shown before any script is downloaded (core/services/boot.service.ts takes it from there).
 * Nothing in it is written by hand: texts come from the dictionaries, styles from the components' SCSS and the
 * global stylesheet, the logo from the design system's splash. The hero is laid out whole but invisible, so that
 * the title lands exactly where the introduction puts it.
 * Runs before `npm run build`, `build:gh-pages` and `start`; `--check` only reports whether index.html is current.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import * as esbuild from 'esbuild';
import * as sass from 'sass';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = p => readFileSync(join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
const APP = 'src/app';

// ---------------------------------------------------------------- texts
const bundle = await esbuild.build({
  stdin: {
    contents: `export { EN } from './core/i18n/en';
      export { PL } from './core/i18n/pl';
      export { reference } from './core/constants/references';
      export { HERO_IMAGE } from './core/constants/hero';
      export { HOW_IDS, HOW_PREFIX } from './core/constants/how-pages';`,
    resolveDir: join(ROOT, APP),
    loader: 'ts'
  },
  bundle: true,
  format: 'esm',
  write: false,
  logLevel: 'silent'
});
const { EN, PL, reference, HERO_IMAGE, HOW_IDS, HOW_PREFIX } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);

const fill = (text, values) => text.replace(/\{(\w+)\}/g, (m, k) => String(values[k] ?? m));
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
/** As app-cited shows it: superscript reference numbers. */
const cited = text =>
  text
    .split(/\s*(\[@[^\]]+\])/)
    .map(part => {
      if (!part.startsWith('[@')) return esc(part);
      const nos = part.slice(1, -1).split(',').map(id => reference(id.trim().replace(/^@/, ''))?.no).filter(Boolean);
      return `<sup class="cite">${nos.sort((a, b) => a - b).map(n => `<a>${n}</a>`).join('<span>,</span>')}</sup>`;
    })
    .join('');

/** The periods of the data, as the introduction words them (entry.component.ts). */
function periods(lang) {
  const file = 'src/assets/data/datasets/index.json';
  if (!existsSync(join(ROOT, file))) return { archive: '…', recent: '…', last: null };
  const all = JSON.parse(read(file)).datasets;
  const archive = all.filter(d => d.group === 'archive').sort((a, b) => a.from.localeCompare(b.from));
  const recent = all.filter(d => d.group === 'recent').flatMap(d => [d.from, d.to]).sort();
  const spans = [];
  for (const d of archive) {
    const last = spans.at(-1);
    if (last && d.from.slice(0, 10) <= last.to.slice(0, 10)) last.to = d.to > last.to ? d.to : last.to;
    else spans.push({ from: d.from, to: d.to });
  }
  const month = new Intl.DateTimeFormat(lang, { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const y = iso => new Date(iso).getUTCFullYear();
  const name = s =>
    s.from.slice(0, 7) === s.to.slice(0, 7) ? month.format(new Date(s.from)) : y(s.from) === y(s.to) ? String(y(s.from)) : `${y(s.from)}\u2060–\u2060${String(y(s.to)).slice(2)}`;
  return {
    archive: new Intl.ListFormat(lang, { type: 'conjunction' }).format(spans.map(name)),
    recent: month.formatRange(new Date(recent[0]), new Date(recent.at(-1))).replace(/\u2009/g, ' '),
    last: [...archive.map(d => d.to), recent.at(-1)].sort().at(-1).slice(0, 10)
  };
}

/** Every text of the first picture in one language, keyed by the data-b attribute that shows it. */
function texts(dict) {
  const g = dict.landing;
  const lang = dict.htmlLang;
  const p = periods(lang);
  const date = iso => new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(iso));
  return {
    name: esc(g.appName),
    nav: Object.values({ a: g.nav.overview, b: g.nav.clouds, c: g.nav.earth, d: g.nav.data, e: g.nav.refs }).map(l => `<span class="bar__link">${esc(l)}</span>`).join(''),
    map: esc(g.toMap),
    mapShort: esc(g.toMapShort),
    lead: cited(fill(g.lead, p)),
    read: esc(g.read),
    byline: esc(p.last ? fill(g.byline, { date: date(p.last) }) : 'KMD Labs'),
    howTitle: esc(dict.how.heading),
    how: HOW_IDS.map(id => `<li><span class="how__link"><span>${esc(dict.how.titles[id])}</span><i class="b-ico"></i></span></li>`).join(''),
    cap: `<b>${esc(g.figure)} 1.</b> ${cited(fill(g.heroCaption, { date: date(HERO_IMAGE.date), my: HERO_IMAGE.marsYear, ls: HERO_IMAGE.ls }))}`,
    intro: esc(dict.splashStatus.intro),
    data: esc(dict.splashStatus.data),
    failed: esc(dict.mapDownload.page),
    reload: esc(dict.mapDownload.reload)
  };
}
const T = { en: texts(EN), pl: texts(PL) };

// ---------------------------------------------------------------- styles
const compile = file => sass.compile(join(ROOT, file), { loadPaths: [join(ROOT, 'src'), join(ROOT, 'src/design-system')], style: 'expanded' }).css;

/** Top-level blocks of a stylesheet: [{ head, body }] (the body of an at-rule is parsed again by the caller). */
function blocks(css) {
  const out = [];
  let depth = 0, start = 0, open = 0;
  css = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@charset[^;]*;/g, '');
  for (let i = 0; i < css.length; i++) {
    if (css[i] === '{' && !depth++) open = i;
    else if (css[i] === '}' && !--depth) {
      out.push({ head: css.slice(start, open).trim(), body: css.slice(open + 1, i).trim() });
      start = i + 1;
    }
  }
  return out;
}

/** The rules of a stylesheet that `select` keeps (it returns the new selector, or null), media queries included. */
function filter(css, select) {
  return blocks(css)
    .map(({ head, body }) => {
      if (head.startsWith('@media')) {
        const inner = filter(body, select);
        return inner && `${head}{${inner}}`;
      }
      if (head.startsWith('@keyframes')) return head.includes('splash') || head.includes('kmd-') ? `${head}{${body}}` : '';
      if (head.startsWith('@')) return '';
      const selectors = head.split(/,(?![^(]*\))/).map(s => select(s.trim(), body)).filter(Boolean);
      return selectors.length ? `${selectors.join(',')}{${body}}` : '';
    })
    .join('');
}

const HERO = /^(\.landing(?![-\w])|\.bar|\.seg|\.hero|\.how(?![-\w])|\.cta(?![-\w])|\.textlink(?![-\w])|\.mono)/;
const scoped = s => (/:(hover|focus|has)|::-webkit|--leaving|--scrolled/.test(s) ? null : `#boot ${s}`);
const entryCss = filter(compile(`${APP}/components/entry/entry.component.scss`), s => (HERO.test(s) ? scoped(s) : null));
const splashCss = filter(compile('src/design-system/ui/splash/splash.component.scss'), s => (s.startsWith('.splash') ? `#boot ${s}` : null));
const citeSource = read(`${APP}/components/cited/cited.component.ts`).match(/styles: `([\s\S]*?)`/)[1];
const citeCss = filter(citeSource, s => (s.startsWith('.cite') ? `#boot ${s}` : null));

// The global stylesheet: its overrides of the loading screen, and the values of every variable used above
// (Sass may drop the quotes of the theme selector: one spelling from here on)
const DARK = ':root[data-theme="dark"]';
const globals = compile('src/styles.scss').replace(/\[data-theme=["']?dark["']?\]/g, '[data-theme="dark"]');
const splashOverrides = filter(globals, s => (s.startsWith(`${DARK} .splash`) ? s.replace(DARK, '#boot') : null));

const OWN = `#boot{position:fixed;inset:0;z-index:301;overflow:hidden;background:var(--color-bg-deep);color:var(--color-text-main);font-family:var(--font-family);line-height:normal;text-align:left;transition:opacity .62s ease;-webkit-text-size-adjust:100%}
body{margin:0;background:#080d16}
#boot.boot--leaving{opacity:0;pointer-events:none}
#boot *,#boot *::before,#boot *::after{box-sizing:border-box}
#boot .landing{animation:none;overflow:hidden;visibility:hidden;background:none}
@media (min-width:961px){#boot .landing{padding-right:6px}}
#boot .hero__title{font-family:var(--font-display)}
#boot.boot--fonts .hero__title{visibility:visible}
#boot .bar__name,#boot .hero__kicker{font-family:var(--font-display)}
#boot .bar__link,#boot .bar__map,#boot .cta,#boot .textlink,#boot .seg__btn,#boot .bar__name{display:inline-block;font-family:inherit;line-height:normal;text-align:center}
#boot .bar__name{font-family:var(--font-display)}
#boot .bar__map,#boot .cta{display:inline-flex}
#boot .b-ico{display:inline-block;width:15px;height:15px}
#boot .cta .b-ico{width:16px;height:16px}
#boot .how__link .b-ico{width:13px;height:13px;flex:none}
#boot div.hero__img{position:relative;aspect-ratio:1;mask-image:none}
#boot .splash{position:absolute;inset:0;z-index:auto;background:radial-gradient(circle at 50% 42%,var(--color-accent-glow-soft),transparent 34%);visibility:visible;padding:0}
#boot .hero__img .splash{inset:-10%}
#boot .hero__img .splash__inner{transform:none}
#boot.boot--link .landing{display:none}
#boot:not(.boot--link)>.splash{display:none}
#boot .boot__failed{position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);width:min(360px,88vw);padding:20px;text-align:center;border:1px solid var(--color-line-strong);border-radius:3px;background:#0f1b2e;visibility:visible}
#boot .boot__failed[hidden]{display:none}
#boot .boot__failed button{height:32px;padding:0 14px;border:0;border-radius:2px;background:var(--hud-ice);color:var(--color-bg-deep);font:600 14px var(--font-family);cursor:pointer}`;

const rules = entryCss + splashCss + splashOverrides + citeCss + OWN;
const values = new Map();
for (const { head, body } of blocks(globals)) {
  if (head !== ':root' && head !== DARK) continue;
  for (const m of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
    // The dark theme wins wherever it is declared
    if (head === DARK || !values.get(m[1])?.dark) values.set(m[1], { value: m[2].trim(), dark: head === DARK });
  }
}
const used = new Set();
const need = css => {
  for (const [, name] of css.matchAll(/var\((--[\w-]+)/g)) {
    if (used.has(name) || !values.has(name)) continue;
    used.add(name);
    need(values.get(name).value);
  }
};
need(rules);
const vars = `#boot{${[...used].sort().map(n => `${n}:${values.get(n).value}`).join(';')}}`;
const css = (vars + rules).replace(/\s*\n\s*/g, '').replace(/\s*([{};,])\s*/g, '$1').replace(/:\s+/g, ':').replace(/;}/g, '}');

// ---------------------------------------------------------------- markup
const svg = read('src/design-system/ui/splash/splash.component.html')
  .match(/<svg[\s\S]*?<\/svg>/)[0]
  .replace(/\s*\[class\.[\w-]+\]="[^"]*"/g, '')
  .replace(/\s*\(animationend\)="[^"]*"/g, '')
  .replace('class="splash__logo"', 'class="splash__logo splash__logo--dark"')
  .replace(/\n\s*/g, ' ');

const sign = key =>
  `<div class="splash" role="status"><div class="splash__inner"><div class="splash__mark" aria-hidden="true">${svg}</div>` +
  `<div class="splash__track" aria-hidden="true"><span class="splash__fill" style="width:${key === 'intro' ? 40 : 30}%"></span></div>` +
  `<p class="splash__status" data-b="${key}">${T.en[key]}</p></div></div>`;
const t = (tag, cls, key) => `<${tag} class="${cls}" data-b="${key}">${T.en[key]}</${tag}>`;

const markup = `<div id="boot">
<div class="landing">
<div class="bar">${t('span', 'bar__name', 'name')}${t('div', 'bar__nav', 'nav')}<div class="bar__tools"><div class="seg"><span class="seg__btn">EN</span><span class="seg__btn">PL</span></div><span class="bar__map">${t('span', 'bar__map-text', 'map')}${t('span', 'bar__map-short', 'mapShort')}<i class="b-ico"></i></span></div></div>
<div class="hero">
<div class="hero__text">${t('div', 'hero__title', 'name')}${t('p', 'hero__lead', 'lead')}<div class="hero__actions"><span class="cta">${t('span', '', 'map')}<i class="b-ico"></i></span>${t('span', 'textlink', 'read')}</div>${t('p', 'hero__byline', 'byline')}${t('p', 'hero__cap hero__cap--inline', 'cap')}<div class="how">${t('div', 'how__title', 'howTitle')}${t('ul', 'how__list', 'how')}</div></div>
<div class="hero__figure" style="margin:0"><div class="hero__img">${sign('intro')}</div>${t('div', 'hero__cap', 'cap')}</div>
</div>
</div>
${sign('data')}
<div class="boot__failed" role="alert" hidden><p data-b="failed">${T.en.failed}</p><button type="button" data-b="reload">${T.en.reload}</button></div>
</div>`;

// The language by the app's own rule (i18n.service.ts), a shared link's plain picture, and a failed code download
const script = `(function(){
var T=${JSON.stringify({ en: {}, pl: T.pl }).replace(/</g, '\\u003c')},boot=document.getElementById('boot'),lang,stored;
try{stored=localStorage.getItem('mars-clouds.lang')}catch(e){}
lang=T.hasOwnProperty(stored)?stored:[].concat(navigator.languages||[],navigator.language||[]).map(function(l){return String(l).slice(0,2).toLowerCase()}).filter(function(l){return T.hasOwnProperty(l)})[0]||'en';
document.documentElement.lang=lang;
if(location.hash)boot.classList.add('boot--link');
// The address of a subpage of the introduction: the plain loading sign, but it is the introduction that loads
var sub=location.hash.indexOf(${JSON.stringify(HOW_PREFIX)})===0;
// Where the title sits depends on the text around it, so it shows once the (preloaded) fonts are in: no jump
var shown=function(){boot.classList.add('boot--fonts')},fonts=document.fonts;
if(fonts&&fonts.load){Promise.all(['400 16px Inter','600 16px Inter','700 40px "Chakra Petch"'].map(function(f){return fonts.load(f,lang==='pl'?'Aą':'A')})).then(shown,shown);setTimeout(shown,1500)}else shown();
Object.keys(T[lang]).forEach(function(key){boot.querySelectorAll('[data-b="'+key+'"]').forEach(function(el){el.innerHTML=T[lang][key]})});
if(sub)boot.querySelector('[data-b="data"]').textContent=boot.querySelector('[data-b="intro"]').textContent;
addEventListener('error',function(e){
if(!e.target||e.target.tagName!=='SCRIPT'||!boot.isConnected)return;
var again=false;try{again=!sessionStorage.getItem('mars-clouds.retried');sessionStorage.setItem('mars-clouds.retried','1')}catch(x){}
if(again){setTimeout(function(){location.reload()},1500);return}
boot.querySelector('.boot__failed').hidden=false;
boot.querySelectorAll('.splash').forEach(function(s){s.style.display='none'})
},true);
boot.querySelector('button').onclick=function(){location.reload()};
})();`;

// ---------------------------------------------------------------- index.html
const index = read('src/index.html');
const between = (html, name, content) => {
  const re = new RegExp(`(<!-- ${name} -->)[\\s\\S]*?(<!-- /${name} -->)`);
  if (!re.test(html)) throw new Error(`src/index.html has no <!-- ${name} --> block`);
  return html.replace(re, (_, a, b) => `${a}\n${content}\n  ${b}`);
};
const next = between(
  between(index, 'boot:style', `  <style>${css}</style>\n  <noscript><style>#boot .splash{display:none}#boot .hero__title{visibility:visible}</style></noscript>`),
  'boot',
  `  ${markup}\n  <script>${script}</script>`
);

// The page's one look is dark: without these the first picture would be drawn in the light theme's colours
if (!splashOverrides || !values.get('--color-bg-deep')?.dark) throw new Error('boot: the dark theme was not found in the global styles');

if (next === index) console.log('boot: src/index.html is current');
else if (process.argv.includes('--check')) {
  console.error('boot: src/index.html is out of date; run `node scripts/build-boot.mjs`');
  process.exit(1);
} else {
  writeFileSync(join(ROOT, 'src/index.html'), next);
  console.log(`boot: src/index.html written (${(next.length / 1000).toFixed(0)} kB)`);
}
