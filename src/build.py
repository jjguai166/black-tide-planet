# Assemble the single-file game: page shell + embedded font + rules + renderer.
import base64, pathlib
here = pathlib.Path(__file__).parent
font = base64.b64encode((here / 'fredoka.woff2').read_bytes()).decode()
face = ('/* Fredoka, (c) The Fredoka Project Authors, SIL Open Font License 1.1 */\n'
        '@font-face{font-family:"Fredoka";font-weight:300 700;font-display:swap;'
        'src:url(data:font/woff2;base64,' + font + ') format("woff2")}')
page = (here / 'head.html').read_text().replace('/*@FONT@*/', face)
page += (here / 'logic.js').read_text() + (here / 'render.js').read_text() + '</script>\n</body>\n</html>\n'
(here / 'index.html').write_text(page)
(here / 'Black Tide Planet.html').write_text(page)
print('built', len(page), 'bytes')
