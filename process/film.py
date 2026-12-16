# Film the game by stepping its clock: 30 game steps per second, one JPEG per step.
import asyncio, sys, os, subprocess
from playwright.async_api import async_playwright
PREVIEW = len(sys.argv) > 1 and sys.argv[1] == 'preview'
HELPERS = """() => {
  window.cap = (a) => { document.getElementById('cap').innerHTML = a; };
  window.at = (dx, dy) => { const R = G.R, a = CELL_ANG; let x = R[6] + (dx*R[0] + dy*R[3])*Math.tan(Math.hypot(dx,dy)*a)/ (Math.hypot(dx,dy)||1), y = R[7] + (dx*R[1] + dy*R[4])*Math.tan(Math.hypot(dx,dy)*a)/(Math.hypot(dx,dy)||1), z = R[8] + (dx*R[2] + dy*R[5])*Math.tan(Math.hypot(dx,dy)*a)/(Math.hypot(dx,dy)||1); const l = Math.hypot(x,y,z); return cellOf(x/l, y/l, z/l); };
  window.put = (e, c) => { e.x = CX[c]; e.y = CY[c]; e.z = CZ[c]; if ('cell' in e) e.cell = c; };
  window.clearAround = (r) => { for (let c = 0; c < NC; c++) if (angCells(CX[c],CY[c],CZ[c],G.px,G.py,G.pz) < r) { OBJ[c] = 0; BLACK[c] = 0; INF[c] = 0; WEBT[c] = 0; } G.items = G.items.filter(i => angCells(i.x,i.y,i.z,G.px,G.py,G.pz) > r); };
  window.slimeAway = () => { for (const s of G.slimes) { s.x = -G.px; s.y = -G.py; s.z = -G.pz; s.cell = cellOf(s.x,s.y,s.z); s.rage = 0; s.held = 0; s.slow = 0; } };
  window.noKeys = () => { for (const k in keys) keys[k] = false; };
  window.aim = (dx, dy) => { const l = Math.hypot(dx,dy); G.fdx = dx/l; G.fdy = dy/l; G.face = Math.atan2(dy, dx); };
  window.steer = (c, run) => { noKeys(); const R = G.R, vx = R[0]*CX[c]+R[1]*CY[c]+R[2]*CZ[c], vy = R[3]*CX[c]+R[4]*CY[c]+R[5]*CZ[c]; if (Math.hypot(vx,vy) < 0.25*CELL_ANG) return true; if (vx > 0.012) keys.right = true; if (vx < -0.012) keys.left = true; if (vy > 0.012) keys.up = true; if (vy < -0.012) keys.down = true; keys.shift = !!run; return false; };
  window.tar = (c) => { BLACK[c] = 1; SPREADT[c] = 99; INF[c] = 0; };
  window.T = 0;
  window.step = (n) => { for (let i = 0; i < (n||1); i++) { T += 1/30; update(1/30); } render(T); updateHud(); updateOverlay(); };
  window.God = () => { G.hp = Math.max(G.hp, 100); };
}"""
# each scene: (seconds, caption, setup js, per-frame js)
S = []
def scene(sec, cap, setup='', frame=''): S.append((sec, cap, setup, frame))
scene(6, '<b>Black Tide Planet</b> · a playable microworld by Zenan', '', '')
scene(5, 'A place: one tiny planet of 2,400 tiles. A creature: a round eight-legged alien. An interaction: silk against a black tide.', '', '')
scene(4, 'The game starts and the camera dives to the hero.', "begin(); slimeAway();", "slimeAway();")
scene(7, '<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> walk. The hero stays in the middle; the planet rolls under it.', "clearAround(2); window.f=0;", "slimeAway(); f++; noKeys(); const p=(f/52|0)%4; keys[['right','up','left','down'][p]]=true;")
scene(6, '<kbd>Shift</kbd> runs, and drains the stamina bar. The globe at the lower left shows where you are.', "", "slimeAway(); noKeys(); keys.right=true; keys.shift=true;")
scene(6, 'Trees and bushes block the way. Tiles you cannot enter are tinted.', "noKeys(); clearAround(4); OBJ[at(2,0)]=TREE; OBJ[at(2,1)]=TREE; OBJ[at(2,-1)]=BUSH; OBJ[at(2,2)]=BUSH; OBJ[at(2,-2)]=TREE; window.tg=at(4,0);", "slimeAway(); steer(tg);")
scene(7, 'Silk wraps a tree or bush, and you can push through it slowly.', "noKeys(); aim(1,0);", "slimeAway(); if (T % 1 < 0.5 && WEBT[at(1,0)]<=0 && OBJ[at(1,0)]) { noKeys(); keys.space=true; } else steer(tg);")
scene(8, 'The slime hunts you at four fifths of your speed. Every tile it crosses turns to tar.', "noKeys(); clearAround(7); const s=G.slimes[0]; put(s, at(-7,2)); window.tg=at(9,0);", "God(); if (T%1<0.02) tg=at(6,0); steer(tg); keys.shift=false; if (angCells(G.slimes[0].x,G.slimes[0].y,G.slimes[0].z,G.px,G.py,G.pz)<3.2) keys.shift=true;")
scene(9, 'Tar spreads on its own, tile by tile, each at its own pace (sped up here). The violet edge is a tile being taken.', "noKeys(); slimeAway(); for (let c=0;c<NC;c++) if (BLACK[c]) SPREADT[c]=0.5+Math.random()*5; window.sp=setInterval(()=>0,1e9);", "slimeAway(); for (let c=0;c<NC;c++) if (BLACK[c] && SPREADT[c]>6) SPREADT[c]=1+Math.random()*5;")
scene(5, 'Touching the slime or its tar costs 30 health a second.', "for (let c=0;c<NC;c++) if (BLACK[c]) SPREADT[c]=60; let b=-1,bd=99; for (let c=0;c<NC;c++) if (BLACK[c]) { const d=angCells(CX[c],CY[c],CZ[c],G.px,G.py,G.pz); if (d<bd){bd=d;b=c;} } window.tg=b; window.f=0;", "slimeAway(); f++; if (f<70) { steer(tg); if (BLACK[G.pcell]) f=70; } else { noKeys(); keys.right=true; } if (G.hp<45) G.hp=45;")
scene(9, 'Hold <kbd>Space</kbd> to spray silk up to eight tiles ahead. One shot cleans one tar tile.', "noKeys(); G.hp=80; clearAround(1.2); for (let i=2;i<=8;i++) for (let j=-1;j<=1;j++) tar(at(-i,j)); aim(-1,0); for (let c=0;c<NC;c++) if (BLACK[c]) SPREADT[c]=99;", "slimeAway(); noKeys(); keys.space=true; const ph=(T*0.5)%3; aim(-1, ph<1?0: ph<2?0.12:-0.12);")
scene(7, 'On clean ground a shot leaves a web for ten seconds. Silk sprays for 10 seconds, then needs 5 to cool.', "aim(0,1); G.silk=2.2;", "slimeAway(); noKeys(); keys.space = G.overheat<=0; const ph=(T*0.6)%3; aim(ph<1?0:ph<2?0.25:-0.25, 1);")
scene(9, 'Silk slows the slime, and it must chew through webs. <kbd>G</kbd> keeps a web under your own feet.', "noKeys(); G.overheat=0; G.silk=10; clearAround(9); const s=G.slimes[0]; put(s, at(9,0)); s.held=0; s.rage=0; aim(1,0); window.f=0; for (const j of [-1,0,1]) WEBT[at(3,j)]=14;", "God(); f++; noKeys(); aim(1,0); if (f<50) keys.space=true; else keys.g=true;")
scene(7, 'But it can only be held for three seconds in all. Then it rages, glows red, and nothing stops it.', "", "God(); noKeys(); const s=G.slimes[0]; if (s.rage>0) { if (angCells(s.x,s.y,s.z,G.px,G.py,G.pz)<6) { keys.left=true; keys.shift=true; } } else { aim(1,0); keys.space=true; }")
scene(8, 'Pick-ups: speed, fire rate, web time, health, power silk, silk frenzy and endless stamina.', "noKeys(); slimeAway(); clearAround(9); G.overheat=0; G.silk=10; G.items.length=0; ['speed','rate','life','heal','frenzy','vigor'].forEach((t,i)=>{ const c=at(2+i*1.6, 0); G.items.push({type:t,x:CX[c],y:CY[c],z:CZ[c]}); }); window.tg=at(12,0); G.hp=60;", "slimeAway(); steer(tg);")
scene(7, 'Silk frenzy: thirty seconds of very fast, free silk. Good for clearing tar.', "noKeys(); G.frenzy=30; for (let i=2;i<=8;i++) for (let j=-3;j<=3;j++) tar(at(j,i));", "slimeAway(); noKeys(); keys.space=true; aim(Math.sin(T*1.6)*0.42, 1);")
scene(9, 'Fences fall only to power silk, seven hits a tile. One ship part waits inside a fence ring.', "noKeys(); G.frenzy=0; clearAround(9); const pc=at(4,0); const p=G.parts[1]; put(p,pc); p.got=false; for (let i=3;i<=5;i++) for (let j=-1;j<=1;j++) if (!(i===4&&j===0)) { const c=at(i,j); OBJ[c]=FENCE; FHP[c]=0; } const ic=at(1.5,0); G.items.push({type:'power',x:CX[ic],y:CY[ic],z:CZ[ic]}); window.tg=at(4,0); window.f=0;", "slimeAway(); f++; if (f<45) { noKeys(); keys.right=true; } else if (OBJ[at(1,0)]===FENCE || (f<150 && OBJ[tg-0]===0 && false)) { noKeys(); aim(1,0); keys.space=true; } else steer(tg);")
scene(8, 'Another part is carried by a small thief. Web it first, then take the part.', "noKeys(); clearAround(9); const cr=G.creature; put(cr, at(5,1)); cr.carrying=true; cr.tangle=0; G.parts[4].got=false; G.parts[4].carried=true; aim(1,0.2); window.f=0;", "slimeAway(); f++; const cr=G.creature; if (cr.tangle>0) { window.tc=cellOf(cr.x,cr.y,cr.z); steer(tc); } else { noKeys(); const R=G.R, vx=R[0]*cr.x+R[1]*cr.y+R[2]*cr.z, vy=R[3]*cr.x+R[4]*cr.y+R[5]*cr.z; aim(vx,vy); keys.space=true; }")
scene(7, 'At the third part the slime tears itself in two.', "noKeys(); clearAround(9); G.parts[0].got=true; G.got=3; const s=G.slimes[0]; put(s, at(4,-1)); G.splitDone=false; startSplit(); window.f=0; window.tg=at(-8,2);", "God(); f++; if (f<80) noKeys(); else { if (f%30===0) tg=at(-6,1); steer(tg, true); }")
scene(6, 'Search too long and an arrow points to the nearest part.', "noKeys(); slimeAway(); clearAround(6); G.sincePart=CFG.HINT_WAIT+1; window.f=0;", "slimeAway(); G.sincePart=CFG.HINT_WAIT+1; f++; noKeys(); keys[['up','right'][(f/60|0)%2]]=true;")
scene(8, 'With all five parts the wreck appears. Stand by it for 45 seconds while both slimes rush you.', "noKeys(); clearAround(9); for (const p of G.parts) p.got=true; G.got=5; G.creature.carrying=false; G.wreckCell=at(3,0); spawnWreck(); slimeAway(); window.tg=at(2,0); G.silk=10; G.overheat=0;", "God(); if (!steer(tg)) {} else { noKeys(); keys.g=true; }")
scene(9, 'Ring the wreck with webs and hold on. Leaving the ring pauses the repair; it never resets.', "G.repair=30;", "God(); noKeys(); keys.space = G.overheat<=0; aim(Math.cos(T*1.3), Math.sin(T*1.3));")
scene(11, 'Repaired. The ship stands up, fires, and leaves the planet.', "noKeys(); put({}, 0); const w=G.wreck; G.R && 0; G.repair=CFG.REPAIR_T-0.3;", "God(); noKeys(); if (G.state==='play' && !G.repairing) steer(G.wreckCell);")
scene(6, 'You escaped.', "", "noKeys();")
scene(6, 'Fail, and the tide takes you. <kbd>R</kbd> plays again.', "window.mortal=true; restart(); T+=0; slimeAway(); clearAround(5); const s=G.slimes[0]; put(s, at(2,0)); G.hp=40;", "noKeys();")
scene(7, '<b>Black Tide Planet</b> · one HTML file, written with Claude Fable 5.2 · jjguai166.github.io/black-tide-planet', "newGame(20261209);", "")
total = sum(s[0] for s in S)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        pg = await b.new_page(viewport={'width': 1920, 'height': 1080}, device_scale_factor=1)
        errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.add_init_script("window.requestAnimationFrame = () => 0;")
        await pg.goto('file:///home/claude/black-tide-planet/game/index.html')
        await pg.add_style_tag(content="#cap{position:fixed;left:50%;bottom:34px;transform:translateX(-50%);max-width:1500px;text-align:center;font:500 31px/1.35 Fredoka,sans-serif;color:#f7f5ff;background:rgba(10,12,40,.82);border:1px solid rgba(255,255,255,.18);border-radius:20px;padding:13px 30px;z-index:9}#cap:empty{display:none}#cap kbd{font-size:25px;padding:1px 9px;border-radius:8px;border-width:1px 1px 3px}#hint{display:none!important}#repair{bottom:calc(var(--u)*40)!important}")
        await pg.evaluate("() => { const d = document.createElement('div'); d.id = 'cap'; document.body.appendChild(d); }")
        await pg.evaluate(HELPERS)
        await pg.evaluate("() => { newGame(20261209); fit(); step(1); }")
        os.makedirs('frames', exist_ok=True); n = 0
        if not PREVIEW:
            ff = subprocess.Popen(['ffmpeg','-y','-loglevel','error','-f','image2pipe','-framerate','30','-c:v','mjpeg','-i','-','-f','lavfi','-i','anullsrc=channel_layout=stereo:sample_rate=48000','-shortest','-c:v','libx264','-preset','veryfast','-crf','17','-maxrate','18M','-bufsize','36M','-pix_fmt','yuv420p','-r','30','-c:a','aac','-b:a','320k','-ar','48000','-movflags','+faststart','out.tmp.mp4'], stdin=subprocess.PIPE)
        for si, (sec, cap, setup, frame) in enumerate(S):
            await pg.evaluate("(a) => { cap(a[0]); (new Function(a[1]))(); }", [cap, setup])
            fn = "(code) => { if (!window.mortal && G.state === 'play') G.hp = Math.max(G.hp, 45); (new Function(code))(); step(1); return G.state + ' hp' + (G.hp|0); }"
            for i in range(sec * 30):
                st = await pg.evaluate(fn, frame)
                if PREVIEW:
                    if i == sec * 30 * 2 // 3: await pg.screenshot(path=f'frames/p{si:02d}.jpg', type='jpeg', quality=70); print(si, st, cap[:50])
                else:
                    if i == sec * 30 - 1: print(si, st, flush=True)
                    ff.stdin.write(await pg.screenshot(type='jpeg', quality=92)); n += 1
        if not PREVIEW: ff.stdin.close(); ff.wait(); os.rename('out.tmp.mp4', 'Black Tide Planet - documentation.mp4')
        print('total s', total, 'frames', n, errs[:3])
        await b.close()
asyncio.run(main())
