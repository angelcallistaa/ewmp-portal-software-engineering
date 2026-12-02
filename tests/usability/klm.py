import json
OP={'K':0.20,'P':1.10,'BB':0.20,'H':0.40,'M':1.35}
R={'form':0.369,'dash':0.363,'modal':0.056,'preview':0.018,'save':0.076,'submit':0.069}
class Seq:
    def __init__(s): s.ops=[]; s.r=0.0; s.steps=[]
    def add(s,op,n=1,why=''):
        s.ops+= [op]*n
        if why: s.steps.append(f"{why}: {('%d'%n if n>1 else '')}{op}")
    def wait(s,k,why=''): s.r+=R[k]; s.steps.append(f"{why}: R({R[k]:.2f}s, measured)")
    def total(s): return sum(OP[o] for o in s.ops)+s.r
    def counts(s): return {o:s.ops.count(o) for o in OP}
def click(s,why): s.add('P',1,why+' (point)'); s.add('BB',1,why+' (click)')
def typ(s,n,why,enter=False):
    s.add('H',1,'hand to keyboard'); s.add('K',n,why); 
    if enter: s.add('K',1,'Enter')
    s.add('H',1,'hand to mouse')
ACTS=[("Course Lecturing - Social Sciences",20,[1,2],False),("Academic Adviser",17,[2],False),("Developing Module - New",15,[1],True)]
def excel_T1():
    s=Seq()
    for name,dlen,nums,scroll in ACTS:
        click(s,'select Semester cell'); click(s,'open dropdown'); s.add('M',1,'choose semester'); click(s,'pick Fall')
        click(s,'select Category cell'); click(s,'open dropdown'); s.add('M',1,'find category'); click(s,'pick category')
        click(s,'select Sub Category cell'); click(s,'open dropdown'); s.add('M',1,'find activity')
        if scroll: click(s,'scroll the dropdown list')
        click(s,'pick activity')
        click(s,'select Description cell'); typ(s,dlen,'type description',True)
        click(s,'scroll right to Required Input column'); s.add('M',1,'read which numbers are required'); click(s,'scroll back')
        for d in nums: click(s,'select number cell'); typ(s,d,'type number',True)
        click(s,'scroll right to Credit and Check columns'); s.add('M',1,'read credit and CEK message'); click(s,'scroll back')
    return s
def portal_T1():
    s=Seq()
    for name,dlen,nums,scroll in ACTS:
        click(s,'Add activity button'); s.wait('modal','modal opens')
        click(s,'open Category list'); s.add('M',1,'find category'); click(s,'pick category')
        click(s,'open Activity list'); s.add('M',1,'find activity'); click(s,'pick activity')
        click(s,'Description field'); typ(s,dlen,'type description')
        s.add('M',1,'read which fields are marked required')
        for d in nums: click(s,'number field'); typ(s,d,'type number')
        s.wait('preview','live credit appears'); s.add('M',1,'read live credit')
        click(s,'Add activity (save)'); s.wait('save','saved')
    return s
def excel_T2():
    s=Seq(); click(s,'open Summary sheet tab'); s.add('M',1,'find the indicator row'); s.add('M',1,'read "kurang X credits"'); return s
def portal_T2():
    s=Seq(); click(s,'Dashboard in sidebar'); s.wait('dash','dashboard loads'); s.add('M',1,'read "Still needed this year"'); return s
def excel_T3():
    s=Seq(); click(s,'open Summary sheet tab'); s.add('M',1,'find the Status column'); s.add('M',1,'scan the 7 category statuses'); return s
def portal_T3():
    s=Seq(); click(s,'Dashboard in sidebar'); s.wait('dash','dashboard loads'); s.add('M',1,'read "Category caps per semester"'); return s
def excel_T4():
    s=Seq(); s.add('H',1,'hand to keyboard'); s.add('K',2,'Ctrl+S save'); s.add('H',1,'hand to mouse')
    click(s,'switch to the email app'); click(s,'Compose'); s.add('M',1,'recall the Head of Faculty address')
    s.add('H',1,'hand to keyboard'); s.add('K',18,'type address'); s.add('K',1,'Tab'); s.add('K',24,'type subject'); s.add('H',1,'hand to mouse')
    click(s,'Attach'); s.add('M',1,'find the saved workbook'); click(s,'select file'); click(s,'Open'); click(s,'Send'); return s
def portal_T4():
    s=Seq(); click(s,'Submit for review'); s.wait('modal','confirm dialog'); s.add('M',1,'read the confirmation'); click(s,'Confirm'); s.wait('submit','submitted'); return s
def excel_T5():
    s=Seq(); click(s,'switch to the email app'); click(s,'search box'); s.add('M',1,'decide what to search'); typ(s,8,'type "approved"',True)
    s.add('M',1,'scan the results'); click(s,'open the reply'); s.add('M',1,'read who and when'); return s
def portal_T5():
    s=Seq(); click(s,'My EWMP form in sidebar'); s.wait('form','page loads'); s.add('M',1,'read the approval progress and history'); return s
T=[('T1','Add three activities',excel_T1,portal_T1),('T2','Find how many credits are still needed',excel_T2,portal_T2),
   ('T3','Check whether any category is over its cap',excel_T3,portal_T3),('T4','Submit the form for review',excel_T4,portal_T4),
   ('T5','Find who approved the form and when',excel_T5,portal_T5)]
out=[]
for tid,name,e,p in T:
    se,sp=e(),p()
    out.append({'id':tid,'name':name,'excel':round(se.total(),1),'portal':round(sp.total(),1),'excel_counts':se.counts(),'portal_counts':sp.counts(),'portal_R':round(sp.r,2)})
    print(tid,name,'| Excel',round(se.total(),1),se.counts(),'| Portal',round(sp.total(),1),sp.counts(),'R',round(sp.r,2))
te=sum(o['excel'] for o in out); tp=sum(o['portal'] for o in out); print('TOTAL',round(te,1),round(tp,1), 'saving %.0f%%'%(100*(te-tp)/te))
json.dump(out,open(__file__.replace('klm.py','klm.json'),'w'),indent=1)
