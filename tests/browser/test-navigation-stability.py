"""Page navigation must not animate the document from a previous scroll position."""
import functools,threading,sys
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright,expect
class Quiet(SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory='/tmp/elomara-membership-ui'))
threading.Thread(target=server.serve_forever,daemon=True).start()
observe='--observe' in sys.argv
def check_scroll_after_click(page, action, target, title=None):
 page.evaluate("""() => {
   window.scrollFrames = [];
   window.addEventListener('click', () => {
     const captureUntil = performance.now() + 850;
     const sample = () => {
       window.scrollFrames.push({
         y: scrollY,
         page: document.querySelector('main')?.dataset.tourPage,
         title: document.querySelector('.settings-page h1')?.textContent
       });
       if (performance.now() < captureUntil) requestAnimationFrame(sample);
     };
     requestAnimationFrame(sample);
   }, { capture: true, once: true });
 }""")
 action()
 page.wait_for_timeout(950)
 frames = [
   frame for frame in page.evaluate('window.scrollFrames')
   if frame.get('page') == target and (title is None or frame.get('title') == title)
 ]
 assert frames, (target, title)
 positions = [round(frame['y'], 1) for frame in frames]
 print(page.viewport_size['width'], target, title or '', 'scroll positions:', positions[:8], 'final:', positions[-1], flush=True)
 if not observe:
  assert all(abs(y) < 1 for y in positions), positions

with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
 for width,height in [(390,844),(1280,900)]:
  page=b.new_page(viewport={'width':width,'height':height},has_touch=True)
  page.goto('http://127.0.0.1:'+str(server.server_port)+'/?scenario=review-manager')
  page.get_by_role('button',name='الشقق والتحصيل',exact=True).click()
  page.evaluate("window.scrollTo({top:1500,behavior:'instant'})")
  check_scroll_after_click(page, lambda:page.get_by_role('button',name='المزيد',exact=True).click(),'more')
  settings=page.get_by_role('button',name='إعدادات التطبيق والحساب',exact=True)
  settings.evaluate("node=>node.scrollIntoView({block:'center',behavior:'instant'})")
  check_scroll_after_click(page, lambda:settings.click(),'app-settings','إعدادات التطبيق')
  page.evaluate("window.scrollTo({top:500,behavior:'instant'})")
  appearance=page.get_by_role('button',name='المظهر',exact=False)
  appearance.evaluate("node=>node.scrollIntoView({block:'center',behavior:'instant'})")
  check_scroll_after_click(page, lambda:appearance.click(),'app-settings','المظهر')
  check_scroll_after_click(page, lambda:page.get_by_role('button',name='رجوع',exact=True).click(),'app-settings','إعدادات التطبيق')
  page.evaluate("window.scrollTo({top:600,behavior:'instant'})")
  check_scroll_after_click(page, lambda:page.get_by_role('button',name='الرئيسية',exact=True).click(),'dashboard')
  page.get_by_role('button',name='المزيد',exact=True).click()
  chat=page.get_by_role('button',name='المساعد الذكي',exact=True)
  chat.evaluate("node=>node.scrollIntoView({block:'center',behavior:'instant'})")
  check_scroll_after_click(page, lambda:chat.click(),'chat')
  if not observe:
   page.mouse.wheel(0,250);page.wait_for_timeout(150)
   assert page.evaluate('scrollY')>0,'normal user scrolling stopped working'
  page.close()
 page=b.new_page(viewport={'width':390,'height':844});page.goto('http://127.0.0.1:'+str(server.server_port)+'/?scenario=tour-resident')
 page.get_by_role('button',name='المزيد',exact=True).click()
 page.evaluate("window.scrollTo({top:400,behavior:'instant'})")
 settings=page.get_by_role('button',name='إعدادات التطبيق والحساب',exact=True);settings.evaluate("node=>node.scrollIntoView({block:'center',behavior:'instant'})")
 check_scroll_after_click(page, settings.click, 'app-settings', 'إعدادات التطبيق')
 check_scroll_after_click(page, lambda: page.get_by_role('button', name='المظهر', exact=False).click(), 'app-settings', 'المظهر')
 check_scroll_after_click(page, lambda: page.get_by_role('button', name='رجوع', exact=True).click(), 'app-settings', 'إعدادات التطبيق')
 print('PASS navigation stability checks' if not observe else 'Baseline observation complete')
 b.close()
server.shutdown()
