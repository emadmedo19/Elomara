"""The apartment list follows the unit number, and the statement button only
opens WhatsApp with a number WhatsApp can actually use."""
import functools,threading,sys
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright,expect
class Quiet(SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=sys.argv[1] if len(sys.argv)>1 else '/tmp/elomara-dialog-fixture'))
threading.Thread(target=server.serve_forever,daemon=True).start()
base='http://127.0.0.1:'+str(server.server_port)

def order(page):
 cards=page.locator('.apartment-compact-card')
 return [c.inner_text().split('\\n')[0] for c in cards.all()]

with sync_playwright() as p:
 browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
 for width in [390,1280]:
  # 1. Numbers sort by value, not as text: 1,2,3,8,10,11,12.
  page=browser.new_page(viewport={'width':width,'height':900},has_touch=True)
  page.goto(base+'/?units=10,2,3,11,8,12,1')
  labels=order(page)
  assert [l.split('·')[0].split()[-1] for l in labels]==['1','2','3','8','10','11','12'],labels
  print('PASS',width,'unit numbers sort by value',[l.split('·')[0].strip() for l in labels])
  page.close()

  # 2. A label with no number keeps its place after the numbered ones.
  page=browser.new_page(viewport={'width':width,'height':900},has_touch=True)
  page.goto(base+'/?units=10,مخزن,2,1')
  labels=order(page)
  assert [l.split('·')[0].split()[-1] for l in labels]==['1','2','10','مخزن'],labels
  print('PASS',width,'non-numeric label stays last',[l.split('·')[0].strip() for l in labels])
  page.close()

  # 3. A stored local number is normalised before WhatsApp opens.
  # window.open is captured rather than followed: the assertion is about the URL
  # the app builds, not about reaching WhatsApp from the test machine.
  page=browser.new_page(viewport={'width':width,'height':900},has_touch=True)
  page.add_init_script("window.__opened=[];window.open=(url)=>{window.__opened.push(url);return null;}")
  page.goto(base+'/?units=1&phone=01280720114')
  page.locator('.apartment-compact-card').first.get_by_title('عرض كشف حساب وتفاصيل الشقة والإيصالات').click()
  details=page.get_by_role('dialog',name='تفاصيل الشقة',exact=True)
  details.get_by_role('button',name='إرسال كشف حساب الشقة',exact=True).click()
  opened=page.evaluate('window.__opened')
  assert len(opened)==1 and opened[0].startswith('https://wa.me/201280720114?text='),opened
  assert not details.get_by_role('alert').count()
  print('PASS',width,'01280720114 opens wa.me/201280720114')
  page.close()

  # 4. A number that cannot be fixed shows the number back and opens nothing.
  page=browser.new_page(viewport={'width':width,'height':900},has_touch=True)
  page.add_init_script("window.__opened=[];window.open=(url)=>{window.__opened.push(url);return null;}")
  page.goto(base+'/?units=1&phone=0128')
  page.locator('.apartment-compact-card').first.get_by_title('عرض كشف حساب وتفاصيل الشقة والإيصالات').click()
  details=page.get_by_role('dialog',name='تفاصيل الشقة',exact=True)
  details.get_by_role('button',name='إرسال كشف حساب الشقة',exact=True).click()
  alert=details.get_by_role('alert')
  expect(alert).to_be_visible()
  expect(alert).to_contain_text('0128')
  assert not page.evaluate('window.__opened'),page.evaluate('window.__opened')
  print('PASS',width,'bad number shows the number back and opens nothing')
  page.close()

  # 5. No stored number says so instead of opening an empty chat.
  page=browser.new_page(viewport={'width':width,'height':900},has_touch=True)
  page.add_init_script("window.__opened=[];window.open=(url)=>{window.__opened.push(url);return null;}")
  page.goto(base+'/?units=1')
  page.locator('.apartment-compact-card').first.get_by_title('عرض كشف حساب وتفاصيل الشقة والإيصالات').click()
  details=page.get_by_role('dialog',name='تفاصيل الشقة',exact=True)
  details.get_by_role('button',name='إرسال كشف حساب الشقة',exact=True).click()
  expect(details.get_by_role('alert')).to_contain_text('مفيش رقم موبايل مسجل')
  assert not page.evaluate('window.__opened'),page.evaluate('window.__opened')
  print('PASS',width,'missing number asks for one')
  page.close()
 browser.close()
print('PASS apartment order and statement number')
