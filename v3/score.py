"""Original 16-second ambient cue. No samples or third-party recording.
Run python v3/score.py from the project. Requires NumPy, SciPy and ffmpeg.
"""
from pathlib import Path
import subprocess, wave, tempfile
import numpy as np
from scipy.signal import butter, sosfilt

sr, seconds = 44100, 16.15
t = np.arange(round(sr*seconds))/sr
mix = np.zeros((len(t),2))
rng = np.random.default_rng(20270214)
tau = 2*np.pi
hz = lambda midi: 440*2**((midi-69)/12)

def layer(start, duration, pan, voice):
    i = round(sr*start)
    n = min(len(t)-i,round(sr*duration))
    x = np.arange(n)/sr
    y = voice(x)
    a = (pan+1)*np.pi/4
    mix[i:i+n] += y[:,None]*np.array([np.cos(a),np.sin(a)])

def envelope(x, attack, release, dur):
    a = np.clip(x/attack,0,1)
    b = np.clip((dur-x)/release,0,1)
    return a*a*(3-2*a)*b*b*(3-2*b)

def pad(midi, duration, amp, seed):
    f = hz(midi)
    return lambda x: amp*envelope(x,2.75,2.15,duration)*(0.84+0.16*np.sin(tau*.31*x+seed))*(
        .52*np.sin(tau*f*x+seed+.24*np.sin(tau*.33*x))+
        .22*np.sin(tau*f*1.0035*x+.9+seed)+
        .15*np.sin(tau*f*.9975*x-1.7+seed)+
        .08*np.sin(2*tau*f*x+.55*np.sin(tau*.49*x))+
        .022*np.sin(3*tau*f*x))

def pluck(midi, amp):
    f=hz(midi)
    return lambda x: amp*np.minimum(1,x/.024)*(
        .73*np.sin(tau*f*x+.17*np.sin(tau*f*2*x))*np.exp(-2.04*x)+
        .18*np.sin(tau*f*2.003*x+.35)*np.exp(-4.4*x)+
        .08*np.sin(tau*f*3.98*x)*np.exp(-6*x))

def pulse(x):
    f = 45*x+19*(1-np.exp(-x/.031))*.031
    return .085*(1-np.exp(-x/.013))*np.exp(-x/.165)*np.sin(tau*f)

# A low, unresolved opening; the higher voices arrive with the true leaves.
for start,duration,notes in [(0,9.15,[38,45,52,53,60]),(6.1,7.6,[34,41,48,53,57]),(10.7,5.7,[38,45,50,53,64,69])]:
    for j,m in enumerate(notes):
        layer(start+.07*j,duration,[0,-.37,.36,-.63,.55,.20][j],
              pad(m,duration,[.10,.046,.035,.024,.016,.013][j],.16+j*.65))
for start in (2.81,4.42,6.04,7.64,9.25,10.86,12.45,13.22):
    layer(start,.69,0,pulse)
for i,(start,midi) in enumerate([(5.6,62),(7.2,65),(8.76,60),(10.35,64),(11.95,69),(13.05,65),(13.92,74)]):
    pan=.47 if i%2 else -.49
    layer(start,2.3,pan,pluck(midi,.041 if i<4 else .057))
    layer(start+.248,2.05,-pan,pluck(midi,.017))
    layer(start+.528,1.65,pan*.67,pluck(midi,.009))
for ch in range(2):
    wind=sosfilt(butter(2,[240,1100],fs=sr,btype='bandpass',output='sos'),
        rng.normal(size=len(t)))
    mix[:,ch] += wind*.031*envelope(t,2.3,3.6,seconds)*(.37+.63*np.minimum(t/12,1))
early=mix.copy()
for i,(delay,gain) in enumerate([(.109,.15),(.171,.10),(.298,.07),(.427,.049),(.659,.036)]):
    n=round(sr*delay)
    mix[n:] += early[:-n,::-1 if i%2==0 else 1]*gain
mix *= envelope(t,.27,1.55,seconds)[:,None]
mix = np.tanh(mix*4.6)*.87
out=Path(__file__).resolve().parent/'assets/germination.mp3'
with tempfile.TemporaryDirectory() as folder:
    wav=Path(folder)/'germination.wav'
    with wave.open(str(wav),'wb') as f:
        f.setparams((2,2,sr,0,'NONE','not compressed'))
        f.writeframes((mix*32767).astype('<i2').tobytes())
    subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-i',str(wav),
        '-codec:a','libmp3lame','-q:a','4','-map_metadata','-1',str(out)],check=True)
