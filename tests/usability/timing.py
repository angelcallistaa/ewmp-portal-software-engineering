import asyncio, json, os, time, statistics, urllib.request
from playwright.async_api import async_playwright
U="http://localhost:4000"
def api(m,p,t=None,b=None):
    r=urllib.request.Request(U+"/api"+p,method=m,data=json.dumps(b).encode() if b is not None else None,headers={"content-type":"application/json",**({"authorization":"Bearer "+t} if t else {})})
    with urllib.request.urlopen(r) as x: return json.loads(x.read() or b"null")
admin=api("POST","/auth/login",None,{"email":"admin@ewmp.test","password":"ewmp1234"})["token"]
meta=api("GET","/meta",admin); head=api("POST","/auth/login",None,{"email":"head.fet@ewmp.test","password":"ewmp1234"})
prog=next(p for p in meta["study_programs"] if p["faculty_id"]==head["user"]["faculty_id"])
T={k:[] for k in ["login","dashboard","form_page","open_modal","live_preview","save","submit"]}
async def run(i):
    em=f"t{i}.{int(time.time()*1000)}@ewmp.test"
    api("POST","/admin/users",admin,{"role":"lecturer","name":f"Timing {i}","email":em,"password":"ewmp1234","study_program":prog["name"]})
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await (await b.new_context(viewport={"width":1440,"height":900})).new_page()
        await pg.goto(U); await pg.wait_for_selector("#em"); await pg.fill("#em",em); await pg.fill("#pw","ewmp1234")
        t=time.perf_counter(); await pg.click("form button.btn-primary"); await pg.wait_for_selector("text=credits this year"); T["login"].append(time.perf_counter()-t)
        t=time.perf_counter(); await pg.goto(U+"/"); await pg.wait_for_selector("text=credits this year"); T["dashboard"].append(time.perf_counter()-t)
        t=time.perf_counter(); await pg.goto(U+"/my-ewmp?semester=Fall"); await pg.wait_for_selector("text=No activities yet"); T["form_page"].append(time.perf_counter()-t)
        t=time.perf_counter(); await pg.get_by_role("button",name="Add activity").first.click(); await pg.wait_for_selector(".modal"); T["open_modal"].append(time.perf_counter()-t)
        await pg.select_option("#cat",label="Teaching"); await pg.select_option("#sub",label="Course Lecturing - Social Sciences"); await pg.wait_for_selector("#course_sks")
        await pg.fill("#desc","Software Engineering"); await pg.fill("#course_sks","3")
        t=time.perf_counter(); await pg.fill("#students","25"); await pg.wait_for_selector(".calc-credit"); T["live_preview"].append(time.perf_counter()-t)
        t=time.perf_counter(); await pg.locator(".modal-foot .btn-primary").click(); await pg.wait_for_selector(".modal",state="detached"); await pg.wait_for_selector("text=Software Engineering"); T["save"].append(time.perf_counter()-t)
        await pg.get_by_role("button",name="Submit for review").click(); await pg.wait_for_selector(".modal")
        t=time.perf_counter(); await pg.locator(".modal-foot .btn-primary").click(); await pg.wait_for_selector("text=Withdraw to edit"); T["submit"].append(time.perf_counter()-t)
        await b.close()
async def main():
    for i in range(10): await run(i)
asyncio.run(main())
out={k:{"n":len(v),"mean_ms":round(statistics.mean(v)*1000),"median_ms":round(statistics.median(v)*1000),"max_ms":round(max(v)*1000)} for k,v in T.items()}
print(json.dumps(out,indent=1)); json.dump(out,open(os.path.join(os.path.dirname(__file__),"timing.json"),"w"),indent=1)
