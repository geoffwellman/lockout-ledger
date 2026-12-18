"""Bounce Billing Active, an eight-bar house cue. Python 3 + NumPy, SciPy, ffmpeg."""
from pathlib import Path
import subprocess
import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve

audio = Path(__file__).resolve().parents[1] / 'public/assets/audio'
rate, beat = 44100, 60/128
size = round(34*beat*rate)
rng = np.random.default_rng(403)
drums, keys, low, vox = np.zeros((4,size,2))
tau = np.pi*2

def clock(seconds):
    return np.arange(round(seconds*rate))/rate

def put(bus, b, x, gain, pan=0):
    start = round(b*beat*rate)
    end = min(start+len(x),size)
    bus[start:end] += (x[:end-start]*gain)[:,None]*np.sqrt([1-pan,1+pan])

def env(t, attack=.004, release=.03):
    return np.clip(t/attack,0,1)*np.clip((t[-1]-t)/release,0,1)

def band(x, lo, hi):
    return sosfilt(butter(3,[lo,hi],btype='bandpass',fs=rate,output='sos'),x)

def hz(note):
    return 440*2**((note-69)/12)

def cut(name, first, last, at):
    raw = subprocess.check_output(['ffmpeg','-v','error','-i',str(audio/'voices'/(name+'.mp3')),
        '-ar',str(rate),'-ac','1','-f','f32le','-'])
    x = np.frombuffer(raw,'<f4')[round(first*rate):round(last*rate)]
    x = band(x,135,8100)
    x = np.tanh(x*.42/np.std(x))*env(np.arange(len(x))/rate)
    put(vox,at,x,.54)
    put(vox,at+.75,x,.066,.63)
    put(vox,at+1.5,x,.032,-.63)

# The entire vocal consists of these three cuts from the game's Overseer.
cut('overseer_act2_deny',0,1.11,.15)
cut('overseer_act2_deny',1.22,2.4,4.1)
cut('overseer_act1_deny',1.65,2.8,21.55)

# Tuned kick with a fast pitch drop and a short click. Leave one beat of
# silence before the second drop to give the last voice cut some space.
t = clock(.438)
pitch = 49 + 116*np.exp(-49*t) + 375*np.exp(-260*t)
kick = np.tanh(1.85*np.sin(tau*np.cumsum(pitch)/rate)*np.exp(-7.4*t))
kick += band(rng.normal(size=len(t)),2100,8000)*np.exp(-355*t)*.44
kick *= env(t,.0007,.046)
for b in range(33):
    if b not in (22,23):
        put(drums,b,kick,.57)
    if b>=32: break
    if b%2 and b!=23:
        for j in range(4):
            t = clock(.21)
            snap = band(rng.normal(size=len(t)),850,10800)
            put(drums,b+j*.019,snap*np.exp(-(19 if j==3 else 128)*t),.235,(j-1.5)*.23)
        put(drums,b,.16*np.sin(tau*195*t)*np.exp(-26*t),1)
    if b in (22,23): continue
    for j in range(1,4):
        if b<8 and j!=2: continue
        t = clock(.24)
        sand = band(rng.normal(size=len(t)),6400,16200)
        decay = 17 if j==2 else 80
        put(drums,b+j*.25+.025*(j%2),sand*np.exp(-decay*t),.135 if j==2 else .063,.39*(j-2))
for b in (8,24):
    t = clock(beat*2)
    air = band(rng.normal(size=len(t)),3100,14300)
    put(drums,b-2,air*(t/t[-1])**3,.115)
    put(drums,b,air*np.exp(-3.1*t),.116)
    for j in range(8):
        t = clock(.091)
        snare = band(rng.normal(size=len(t)),470,7600)
        put(drums,b-1+j*.125,snare*np.exp(-43*t),.034+.012*j)

def bass(b, note, length):
    t = clock(beat*length)
    p = tau*hz(note)*t
    x = np.sin(p)+.46*np.sin(2*p)+.26*np.sin(3*p)+.17*np.sin(4*p)*np.exp(-9*t)
    put(low,b,np.tanh(1.23*x)*env(t,.007,.036),.36)

def piano(b, notes, length):
    t = clock(beat*length)
    for i,n in enumerate(notes):
        f = hz(n)
        # Stretched partials and the second string of each key.
        x = sum(a*np.sin(tau*f*k*(1+.00014*k*k)*t)*np.exp(-(2.8+.95*k)*t)
                for k,a in enumerate([0,1,.65,.27,.2,.16,.062,.046,.025]))
        x += .66*np.sin(tau*f*1.004*t)*np.exp(-3.28*t)
        put(keys,b+i*.004,x*env(t),.071,(i-1.5)*.29)

def saw(b, note, length, level):
    t = clock(length*beat)
    for offset in [-1,0,1]:
        f = hz(note+offset*.136)
        p = tau*f*(t-.0011*np.exp(-82*t))+rng.uniform(0,tau)
        x = sum(np.sin(k*p)/k for k in range(1,14))
        put(keys,b,x*env(t,.013,.045),level,offset*.83)

# D minor. Syncopated piano stabs over a pumping offbeat bass.
changes = [(38,[53,57,60,65]), (34,[53,57,62,65]),
           (29,[53,57,60,67]), (36,[52,55,60,64])]
for bar in range(8):
    b = bar*4
    root, notes = changes[bar%4]
    for j in range(4):
        if bar==5 and j>=1: break
        bass(b+j+.34,root,.62)
        if j%2: bass(b+j+.04,root+12,.23)
    for offset, length in [(0,.63),(.76,.48),(1.5,.83),(2.5,.47),(3.26,.69)]:
        if bar==5 and offset>1: break
        piano(b+offset,notes,length)
    if bar>=2 and bar!=5:
        for n in notes:
            saw(b,n,3.95,.021)
# Two statements of the hook, answering on a different chord.
for b in (8,24):
    for pos,n,duration in [(0,81,.68),(.75,79,.45),(1.5,77,.88),(2.75,72,.43),
                           (3.5,77,.83),(4.5,79,.43),(5.25,76,.58),(6,72,.35),
                           (6.5,74,1.28)]:
        saw(b+pos,n,duration,.061)
        piano(b+pos,[n-12,n],duration)
piano(32,[50,57,62,65],1.9)

def room(bus, seconds, level):
    for channel in bus.T:
        t = clock(seconds)
        ir = rng.normal(size=len(t))*np.exp(-5*t/seconds)
        ir[:960] = 0
        channel += level*fftconvolve(channel,ir)[:size]

room(keys,1.45,.0038)
room(vox,.73,.0028)
t = np.arange(size)/rate
# Sidechain release between kicks. Keep the voice in front throughout.
phase = t%beat
pump = .17+.83*(1-np.exp(-np.maximum(0,phase-.045)*11))
pump *= .58+.42*np.clip((beat-phase)/.012,0,1)
mix = drums + vox + pump[:,None]*(low+keys)
mix = np.tanh(mix*1.35)*.916*env(t,.002,.31)[:,None]
subprocess.run(['ffmpeg','-v','error','-y','-f','f32le','-ar',str(rate),'-ac','2','-i','-',
    '-b:a','160k','-metadata','title=Billing Active','-metadata','artist=Workhouse 403',
    str(audio/'billing-active.mp3')], input=mix.astype('<f4').tobytes(),check=True)
