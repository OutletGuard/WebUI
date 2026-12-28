import { readFile, writeFile } from 'node:fs/promises'

// The editable entry lives in src/. Keep the top-level file usable by double-click.
const html = await readFile(new URL('./dist/index.html', import.meta.url), 'utf8')
if (/<script\b[^>]*\bsrc=["']/i.test(html) || !html.includes('<script') || /<img\b/i.test(html.slice(html.lastIndexOf('<body>')))) {
  throw new Error('请检查 Vite 构建，入口需要完整内嵌程序，不能使用截图。')
}
const notices = await readFile(new URL('./dist/licenses.md', import.meta.url), 'utf8')
const text = notices.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
const standalone = html.replace('</body>', () => '<template id="licenses">' + text + '</template></body>')
  .replace(/[ \t]+$/gm, '')
  .replace(/^ +\t/gm, '\t')
await writeFile(new URL('./index.html', import.meta.url), standalone)
