import sys, threading, functools
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright, expect
class Quiet(SimpleHTTPRequestHandler):
 def log_message(self,*args): pass
server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=sys.argv[1] if len(sys.argv)>1 else '/tmp/elomara-dialog-fixture'))
threading.Thread(target=server.serve_forever,daemon=True).start()
url='http://127.0.0.1:'+str(server.server_port)
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
 for width in [320,390]:
  page=browser.new_page(viewport={'width':width,'height':844},has_touch=True)
  page.goto(url)
  tabs=page.get_by_role('group',name='أقسام الشقق والتحصيل')
  cards=tabs.get_by_role('button')
  expect(cards).to_have_count(3)
  boxes=[card.bounding_box() for card in cards.all()]
  assert all(box and box['x']>=0 and box['x']+box['width']<=width+1 for box in boxes),boxes
  assert max(box['y'] for box in boxes)-min(box['y'] for box in boxes)<1,boxes
  assert tabs.evaluate('(node)=>node.scrollWidth<=node.clientWidth'),boxes
  assert tabs.evaluate("""node => {
    const style = getComputedStyle(node);
    const available = node.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const widths = Array.from(node.children, card => card.getBoundingClientRect().width);
    return style.display === 'grid'
      && Math.max(...widths) - Math.min(...widths) < 1
      && Math.abs(widths.reduce((sum, width) => sum + width, 0) + 2 * parseFloat(style.columnGap) - available) < 1;
  }"""),boxes
  for name in ['قائمة الشقق','قائمة الإيصالات','قائمة التدقيق']:
   expect(tabs.get_by_text(name,exact=True)).to_be_visible()
  for card in [cards.nth(1),cards.nth(2),cards.nth(0)]:
   card.tap()
   expect(card).to_have_attribute('aria-pressed','true')
   expect(tabs.locator('[aria-pressed="true"]')).to_have_count(1)
  page.close()
 page=browser.new_page(viewport={'width':320,'height':844},has_touch=True)
 page.goto(url+'/?role=owner')
 owner_tabs=page.get_by_role('group',name='أقسام الشقق والتحصيل')
 expect(owner_tabs.get_by_role('button')).to_have_count(2)
 expect(owner_tabs.get_by_text('قائمة التدقيق',exact=True)).to_have_count(0)
 page.close()
 for width,height in [(390,844),(1280,900)]:
  page=browser.new_page(viewport={'width':width,'height':height},has_touch=True)
  errors=[];page.on('pageerror',lambda error:errors.append(str(error)))
  page.goto(url)
  for repeat in range(3):
   page.get_by_title('عرض كشف حساب وتفاصيل الشقة والإيصالات').last.click()
   expect(page.get_by_role('dialog',name='تفاصيل الشقة',exact=True)).to_be_visible()
   page.get_by_role('dialog').get_by_role('button',name='تسجيل سداد جديد',exact=True).click()
   expect(page.get_by_role('dialog')).to_have_count(1)
   expect(page.get_by_role('dialog')).to_have_attribute('aria-labelledby','payment-modal-title')
   assert page.evaluate('document.body.style.overflow')=='hidden'
   page.get_by_role('button',name='إلغاء',exact=True).click()
   expect(page.get_by_role('dialog')).to_have_count(0)
   assert page.evaluate('document.body.style.overflow')==''
   page.mouse.move(width//2,height//2);page.mouse.wheel(0,-600);page.wait_for_timeout(50)
  for action in ['cancel','close','save']:
   page.get_by_title('عرض كشف حساب وتفاصيل الشقة والإيصالات').last.click()
   page.get_by_role('dialog').get_by_role('button',name='تعديل بيانات الشقة',exact=True).click()
   expect(page.get_by_role('dialog')).to_have_count(1)
   dialog=page.get_by_role('dialog')
   expect(dialog).to_have_attribute('aria-labelledby','apartment-form-title')
   assert dialog.evaluate('(node)=>node.parentElement===document.body')
   assert page.evaluate('document.body.style.overflow')=='hidden'
   box=dialog.locator('form').bounding_box()
   assert box['y']>=0 and box['y']+box['height']<=height,box
   if action=='cancel': dialog.get_by_role('button',name='إلغاء',exact=True).click()
   elif action=='close': dialog.get_by_role('button',name='إغلاق تعديل الشقة',exact=True).click()
   else:
    dialog.locator('input').nth(2).fill('اسم بعد التعديل')
    dialog.get_by_role('button',name='حفظ تعديلات الشقة',exact=True).click()
   expect(page.get_by_role('dialog')).to_have_count(0)
   assert page.evaluate('document.body.style.overflow')==''
  page.get_by_title('عرض كشف حساب وتفاصيل الشقة والإيصالات').last.click()
  expect(page.get_by_role('dialog').get_by_text('اسم بعد التعديل',exact=True)).to_be_visible()
  page.get_by_role('button',name='إغلاق',exact=True).click()
  page.get_by_title('قيد دفعة سداد جديدة لهذه الشقة').last.click()
  page.get_by_role('button',name='تأكيد وقيد السداد',exact=True).click()
  expect(page.get_by_role('dialog')).to_have_count(0)
  assert page.evaluate('document.body.style.overflow')==''
  page.get_by_title('عرض كشف حساب وتفاصيل الشقة والإيصالات').last.click()
  # heading renamed from 'سجل المدفوعات والإيصالات السابقة' to 'سجل الدفعات' when the
  # details screen was rebuilt around the remaining-amount hero; assertion tracks the label.
  expect(page.get_by_role('dialog').get_by_text('سجل الدفعات',exact=False)).to_be_visible()
  for action in ['cancel','escape','confirm']:
   details=page.get_by_role('dialog',name='تفاصيل الشقة',exact=True)
   trigger=details.get_by_title('حذف هذه الدفعة').last
   trigger.click()
   dialog=page.get_by_role('alertdialog',name='تأكيد حذف دفعة سداد للشقة')
   expect(dialog).to_be_visible()
   assert dialog.evaluate('(node)=>node.parentElement.parentElement===document.body')
   box=dialog.bounding_box()
   assert box['y']>=0 and box['y']+box['height']<=height,box
   assert abs(box['y']+box['height']/2-height/2)<2,box
   expect(dialog.get_by_role('button',name='إلغاء')).to_be_focused()
   assert details.locator('[inert]').count()==1
   if action=='escape': page.keyboard.press('Escape')
   else: dialog.get_by_role('button',name='إلغاء' if action=='cancel' else 'تأكيد حذف الدفعة نهائياً',exact=True).click()
   expect(dialog).to_have_count(0)
   assert page.evaluate('document.body.style.overflow')=='hidden'
   if action!='confirm': expect(trigger).to_be_focused()
  expect(details.get_by_title('حذف هذه الدفعة')).to_have_count(0)
  details.get_by_role('button',name='تسجيل سداد جديد',exact=True).click()
  page.get_by_role('button',name='تأكيد وقيد السداد',exact=True).click()
  page.get_by_title('عرض كشف حساب وتفاصيل الشقة والإيصالات').last.click()
  print('PASS',width,'apartment payment deletion centered; focus; cancel; Escape; confirm; parent stays open')
  page.get_by_role('button',name='إغلاق',exact=True).click()
  page.get_by_role('button',name='سجل جميع الإيصالات والمدفوعات',exact=False).click()
  for action in ['cancel','confirm']:
   page.get_by_title('حذف هذه الدفعة').last.click()
   dialog=page.get_by_role('alertdialog',name='تأكيد حذف دفعة السداد')
   expect(dialog).to_be_visible()
   assert dialog.evaluate('(node)=>node.parentElement.parentElement===document.body')
   overlay=dialog.locator('..').bounding_box()
   assert overlay=={'x':0,'y':0,'width':width,'height':height},overlay
   box=dialog.bounding_box()
   assert box['y']>=0 and box['y']+box['height']<=height,box
   assert abs(box['y']+box['height']/2-height/2)<2,box
   assert page.evaluate('document.body.style.overflow')=='hidden'
   dialog.get_by_role('button',name='إلغاء' if action=='cancel' else 'تأكيد حذف الدفعة',exact=True).click()
   expect(dialog).to_have_count(0)
   assert page.evaluate('document.body.style.overflow')==''
  expect(page.get_by_title('حذف هذه الدفعة')).to_have_count(0)
  print('PASS',width,'payment delete overlay covers viewport; dialog centered; cancel/confirm; scroll restored')
  page.get_by_role('button',name='كشف الشقق وسداد الوحدات',exact=False).click()
  page.get_by_role('button',name='تبديل الشاشة',exact=True).click()
  assert page.evaluate('document.body.style.overflow')==''
  page.get_by_role('button',name='تبديل الشاشة',exact=True).click()
  page.get_by_title('عرض كشف حساب وتفاصيل الشقة والإيصالات').last.click()
  page.get_by_role('button',name='تبديل الشاشة',exact=True).evaluate('(button)=>button.click()')
  expect(page.get_by_role('dialog')).to_have_count(0)
  assert page.evaluate('document.body.style.overflow')==''
  # Out-of-order closing and pre-existing style are both preserved, including StrictMode.
  page.evaluate("document.body.style.overflow='auto'")
  page.get_by_role('button',name='فتح قفلين',exact=True).click()
  assert page.evaluate('document.body.style.overflow')=='hidden'
  page.get_by_role('button',name='إغلاق الأول',exact=True).click()
  assert page.evaluate('document.body.style.overflow')=='hidden'
  page.get_by_role('button',name='إغلاق الثاني',exact=True).click()
  assert page.evaluate('document.body.style.overflow')=='auto'
  assert not errors,errors
  print('PASS',width,'details → apartment edit → cancel/close/save inside viewport; payment → cancel/save; repeat/reopen; navigation/unmount; overlapping lock cleanup')
  page.close()
 page=browser.new_page(viewport={'width':390,'height':844});page.goto(url+'/?role=owner')
 page.get_by_title('عرض كشف حساب وتفاصيل الشقة والإيصالات').last.click()
 expect(page.get_by_role('button',name='تسجيل سداد جديد',exact=True)).to_have_count(0)
 page.get_by_role('button',name='إغلاق',exact=True).click()
 assert page.evaluate('document.body.style.overflow')==''
 print('PASS owner role still cannot record payments; details close restores scrolling')
 browser.close()
server.shutdown()
