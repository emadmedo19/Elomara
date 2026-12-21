import os
import sys
from playwright.sync_api import sync_playwright,expect

def fill_new_building(page,name,units='4',floors='2'):
 # Walk the five-step setup wizard the way a person does: type, then name and address,
 # the unit and floor pair, the manager pair, the monthly subscription, no exceptional
 # collection, the opening cash, then confirm and save.
 page.get_by_role('button',name='تسجيل عقار جديد',exact=False).click()
 page.get_by_placeholder('مثال: برج الياسمين 7').fill(name)
 page.get_by_placeholder('الحي، المدينة').fill('القاهرة')
 page.get_by_label('عدد شقق',exact=True).fill(units)
 page.get_by_label('عدد الأدوار',exact=True).fill(floors)
 page.get_by_label('اسم المدير 1',exact=True).fill('مدير الاختبار')
 page.get_by_label('موبايل المدير 1',exact=True).fill('01000000000')
 page.get_by_role('button',name='التالي',exact=True).click()
 page.get_by_label('الاشتراك الشهري لكل شقة (ج.م)',exact=True).fill('1200')
 page.get_by_role('button',name='التالي',exact=True).click()
 page.get_by_role('button',name='التالي',exact=True).click()
 page.get_by_label('الموجود حاليًا في خزينة العمارة (ج.م)',exact=True).fill('0')
 page.get_by_role('button',name='التالي',exact=True).click()
 page.get_by_label('راجعت مدفوعات الشقق ورصيد الخزينة وأؤكد صحتها').check()
 page.get_by_role('button',name='حفظ وبدء الاستخدام',exact=True).click()

with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('ELOMARA_TEST_CHROMIUM','/usr/bin/chromium'),headless=True,args=['--no-sandbox'])
 for scenario in ['normal','race','early-race','error','pending','hang','switch','switch-inflight','autounits']:
  page=b.new_page(viewport={'width':390,'height':844});navigations=[];page.on('framenavigated',lambda frame:navigations.append(frame.url) if frame==page.main_frame else None)
  page.add_init_script("""const timer=setTimeout;window.setTimeout=(fn,ms,...args)=>timer(fn,ms===5600?0:ms===7000?50:ms,...args);window.falseOnboarding=false;new MutationObserver(()=>{/* Ignore the body while the setup wizard overlay is open: the login screen behind it still contains 'اختار طريقة البدء' for the moment between saving and the membership handoff, which is a correct flow. The flag still trips if the app ever comes back to onboarding without the wizard open. */if(window.mock?.created&&!document.querySelector('[data-building-setup]')&&document.body?.textContent.includes('اختار طريقة البدء'))window.falseOnboarding=true}).observe(document,{childList:true,subtree:true});""")
  page.goto((sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:5188')+'/?scenario='+scenario)
  page.wait_for_function("window.mock?.fixture==='elomara-membership-fixture-v1'")
  if scenario=='pending':
   page.get_by_role('button',name='أنا مدير — تسجيل عمارة أو كومباوند أو قرية',exact=True).click()
   fill_new_building(page,'عمارة جديدة')
  else:
   page.get_by_role('button',name='+ إضافة أول عمارة',exact=True).click()
   if scenario=='autounits':
    fill_new_building(page,'عمارة بعد الحذف',units='14',floors='4')
   else:
    fill_new_building(page,'عمارة بعد الحذف')
  if scenario=='switch-inflight':
   page.wait_for_function('window.mock.created&&window.authState.loading')
   page.evaluate("window.mock.emit('SIGNED_IN',{id:'other',email:'other@example.invalid',user_metadata:{}})")
   page.wait_for_function("window.authState.id==='other'&&window.authState.profile?.uid==='other'&&!window.authState.admin&&!window.authState.error&&!window.authState.loading")
   page.wait_for_timeout(150)
   assert page.evaluate('window.authState.id')=='other'
   assert page.get_by_role('button',name='المزيد',exact=True).count()==0
   print('PASS identity switch during an unresponsive membership read cannot restore the previous account')
   page.close();continue
  if scenario in ['error','hang','switch']:
   page.get_by_role('heading',name='العمارة محفوظة',exact=True).wait_for(timeout=12000)
   assert not page.evaluate('window.falseOnboarding')
   assert page.evaluate('window.mock.calls')==1
   if scenario=='switch':
    page.evaluate("window.mock.emit('SIGNED_IN',{id:'other',email:'other@example.invalid',user_metadata:{}})")
    page.wait_for_function("window.authState.id==='other'&&window.authState.profile?.uid==='other'&&!window.authState.admin&&!window.authState.error")
    assert page.get_by_role('button',name='المزيد',exact=True).count()==0
    print('PASS identity switch cancels membership handoff and does not expose previous manager data')
    page.close();continue
   page.evaluate('window.mock.staleReads=0;window.mock.unhang=true')
   page.get_by_role('button',name='إعادة المحاولة',exact=True).click()
  page.get_by_role('button',name='المزيد',exact=True).wait_for(timeout=12000)
  expect(page.get_by_label('اختيار العقار',exact=True)).to_have_value('new-building')
  assert page.evaluate('window.authState.admin') and page.evaluate('window.authState.profile.buildingId')=='new-building'
  assert not page.evaluate('window.falseOnboarding')
  assert page.evaluate('window.mock.calls')==1
  assert len(navigations)==1,navigations
  print('PASS '+scenario+': actual AuthProvider and App verify membership, suppress stale onboarding, reach dashboard without reload or repeated creation')
  if scenario=='autounits':
   page.get_by_role('button',name='الشقق والتحصيل',exact=True).click()
   page.get_by_role('button',name='كشف الشقق وسداد الوحدات (14)',exact=False).wait_for()
   assert page.evaluate('window.mock.apartments.length')==14
   assert 'لا توجد شقق مطابقة' not in page.locator('body').inner_text()
   print('PASS generated apartment records appear immediately in Collections without reopening the app')
  if scenario=='normal':
   page.evaluate("window.mock.forcePending=true;window.mock.emit('TOKEN_REFRESHED')")
   page.wait_for_function("window.authState.admin===false&&window.authState.profile?.role==='pending'")
   print('PASS verified role revocation still applies after the handoff completes')
  page.close()
 b.close()
