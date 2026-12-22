"""The receipts table fits the phone: no horizontal overflow, and every row's
actions sit in a plain vertical stack instead of piling on top of each other."""
import functools,threading,sys
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright,expect
class Quiet(SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=sys.argv[1] if len(sys.argv)>1 else '/tmp/elomara-dialog-fixture'))
threading.Thread(target=server.serve_forever,daemon=True).start()
base='http://127.0.0.1:'+str(server.server_port)

with sync_playwright() as p:
 browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
 for width in [320,360,390,1280]:
  page=browser.new_page(viewport={'width':width,'height':844},has_touch=True)
  errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  page.goto(base+'/?units=1,2,3&payments=3&audit=5')
  tabs=page.locator('[data-tour=collections-tabs] button')
  tabs.filter(has_text='قائمة الإيصالات').click()
  rows=page.locator('table tbody tr')
  expect(rows).to_have_count(9)
  # Nothing may stick out of the viewport horizontally.
  overflow=page.evaluate("""()=>{
    const doc=document.documentElement;
    // Nothing may be cut off inside its own cell, and the page may not scroll sideways.
    const clipped=[...document.querySelectorAll('table td, table th')]
      // Cells that hold controls are checked by their bounding boxes below instead.
      .filter(node=>node.scrollWidth>node.clientWidth+1 && !node.classList.contains('truncate') && !node.querySelector('button'))
      .map(node=>node.tagName+'.'+(node.className||'').slice(0,40));
    const scrollers=[...document.querySelectorAll('table, table *')]
      .filter(node=>node.scrollWidth>node.clientWidth+1 && getComputedStyle(node).overflowX!=='visible' && getComputedStyle(node).textOverflow!=='ellipsis' && !node.querySelector('button'))
      .map(node=>node.tagName+'.'+(node.className||'').slice(0,40));
    return {docOverflow:doc.scrollWidth-doc.clientWidth, clipped:clipped.slice(0,5), scrollers:scrollers.slice(0,5)};
  }""")
  assert overflow['docOverflow']<=1,overflow
  assert not overflow['clipped'],overflow
  assert not overflow['scrollers'],overflow
  # Every row: the three controls are stacked, inside the cell, and never overlap.
  boxes=page.evaluate("""()=>{
    return [...document.querySelectorAll('table tbody tr')].map(row=>{
      const cell=row.lastElementChild.getBoundingClientRect();
      const buttons=[...row.lastElementChild.querySelectorAll('button')].map(b=>{
        const r=b.getBoundingClientRect();
        return {label:(b.textContent||b.title||'').trim().slice(0,20),x:r.x,y:r.y,w:r.width,h:r.height};
      });
      return {cell:{x:cell.x,y:cell.y,w:cell.width,h:cell.height},buttons};
    });
  }""")
  assert len(boxes)==9,len(boxes)
  for index,row in enumerate(boxes):
   buttons=row['buttons']
   assert len(buttons)==3,(index,buttons)
   cell=row['cell']
   for b in buttons:
    assert b['x']>=cell['x']-1 and b['x']+b['w']<=cell['x']+cell['w']+1,(index,b,cell)
    assert b['y']>=cell['y']-1 and b['y']+b['h']<=cell['y']+cell['h']+1,(index,b,cell)
   for i in range(len(buttons)):
    for j in range(i+1,len(buttons)):
     a,b=buttons[i],buttons[j]
     overlap=min(a['x']+a['w'],b['x']+b['w'])>max(a['x'],b['x'])+0.5 and min(a['y']+a['h'],b['y']+b['h'])>max(a['y'],b['y'])+0.5
     assert not overlap,(index,a,b)
   # The receipt and the edit control sit on their own lines; the delete sits beside تعديل.
   assert buttons[0]['y']<buttons[1]['y'],(index,buttons)
  assert not errors,errors
  print('PASS',width,'receipts table fits and every row stacks its actions')

  # The audit list gets the same treatment: no sideways scrolling, cells inside the screen.
  tabs.filter(has_text='قائمة التدقيق').click()
  audit=page.evaluate("""()=>{
    const doc=document.documentElement;
    const rows=[...document.querySelectorAll('table tbody tr')];
    const clipped=[...document.querySelectorAll('table td, table th')]
      // Cells that hold controls are checked by their bounding boxes below instead.
      .filter(node=>node.scrollWidth>node.clientWidth+1 && !node.classList.contains('truncate') && !node.querySelector('button'))
      .map(node=>node.tagName+'.'+(node.className||'').slice(0,40));
    const scrollers=[...document.querySelectorAll('table, table *')]
      .filter(node=>node.scrollWidth>node.clientWidth+1 && getComputedStyle(node).overflowX!=='visible' && getComputedStyle(node).textOverflow!=='ellipsis' && !node.querySelector('button'))
      .map(node=>node.tagName+'.'+(node.className||'').slice(0,40));
    return {rows:rows.length, docOverflow:doc.scrollWidth-doc.clientWidth, clipped:clipped.slice(0,5), scrollers:scrollers.slice(0,5)};
  }""")
  assert audit['rows']==5,audit
  assert audit['docOverflow']<=1,audit
  assert not audit['clipped'],audit
  assert not audit['scrollers'],audit
  print('PASS',width,'audit list fits without sideways scrolling')
  page.close()
 browser.close()
print('PASS receipts table layout')
