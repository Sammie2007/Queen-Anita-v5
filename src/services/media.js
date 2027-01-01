import { spawn } from 'node:child_process';
const signatures = {
  png: b=>b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])),
  jpeg: b=>b[0]===255&&b[1]===216&&b[2]===255,
  webp: b=>b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP',
  gif: b=>/^GIF8[79]a$/.test(b.toString('ascii',0,6)),
  mp4: b=>b.toString('ascii',4,8)==='ftyp',
  ogg: b=>b.toString('ascii',0,4)==='OggS',
  mp3: b=>b.toString('ascii',0,3)==='ID3'||(b[0]===255&&(b[1]&224)===224),
  wav: b=>b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WAVE',
  pdf: b=>b.toString('ascii',0,5)==='%PDF-'
};
export function detect(buffer){return Object.keys(signatures).find(k=>signatures[k](buffer));}
// Constant (not user-supplied) filters; bounded in time, level and output.
export const audioEffects=Object.freeze({
  bass:'bass=g=5:f=100',
  deep:'asetrate=35000,aresample=44100,atempo=1.26',
  fast:'atempo=1.35',
  slow:'atempo=0.8',
  nightcore:'asetrate=54000,aresample=44100',
  reverse:'areverse',
  robot:'tremolo=f=25:d=0.8',
  smooth:'lowpass=f=6000',
  chipmunk:'asetrate=57000,aresample=44100,atempo=0.8',
  crunch:'acrusher=bits=7:mix=0.3',
  normalize:'loudnorm=I=-18:TP=-2:LRA=11'
});
export const imageEffects=Object.freeze({
  hd:"scale=w='min(iw*2,1600)':h='min(ih*2,1600)':force_original_aspect_ratio=decrease,unsharp=5:5:0.65",
  grayscale:'scale=1280:1280:force_original_aspect_ratio=decrease,hue=s=0',
  brighten:'scale=1280:1280:force_original_aspect_ratio=decrease,eq=brightness=0.08:contrast=1.08',
  blur:'scale=1280:1280:force_original_aspect_ratio=decrease,boxblur=4:1'
});
export async function collect(stream, max, timeoutMs=20000){
  const parts=[];let n=0;const timer=setTimeout(()=>stream.destroy?.(Error('Media download timed out.')),timeoutMs);timer.unref?.();
  try{for await(const chunk of stream){const b=Buffer.from(chunk);n+=b.length;if(n>max){stream.destroy?.();throw Error('Media exceeds configured size limit.');}parts.push(b);}return Buffer.concat(parts,n);}
  finally{clearTimeout(timer);}
}
export function ffmpegConvert(input, kind, config) {
  if(!Buffer.isBuffer(input)||input.length>config.maxMedia||!['png','jpeg','webp','gif','mp4','ogg','mp3','wav'].includes(detect(input)))throw Error('Unsupported or oversized media.');
  const variants={
    sticker:['-frames:v','1','-vf','scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=white@0,format=rgba','-c:v','libwebp','-quality','75','-f','webp'],
    image:['-frames:v','1','-vf','scale=1280:1280:force_original_aspect_ratio=decrease','-c:v','png','-f','image2pipe'],
    audio:['-t','120','-vn','-c:a','libmp3lame','-b:a','96k','-f','mp3'],
    voice:['-t','120','-vn','-c:a','libopus','-b:a','32k','-f','ogg'],
    speechwav:['-t','30','-vn','-ac','1','-ar','16000','-c:a','pcm_s16le','-f','wav'],
    cloudimage:['-frames:v','1','-vf','scale=1024:1024:force_original_aspect_ratio=decrease','-c:v','png','-f','image2pipe'],
    motion:['-frames:v','72','-vf',"scale=720:720:force_original_aspect_ratio=decrease,pad=720:720:(ow-iw)/2:(oh-ih)/2:color=black,zoompan=z='min(zoom+0.0015,1.12)':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d=72:s=512x512:fps=24,format=yuv420p",'-an','-c:v','libx264','-preset','veryfast','-movflags','frag_keyframe+empty_moov','-f','mp4'],
    jail:['-frames:v','1','-vf','scale=1024:1024:force_original_aspect_ratio=decrease,drawbox=x=iw/6:y=0:w=iw/30:h=ih:color=black@0.8:t=fill,drawbox=x=iw/3:y=0:w=iw/30:h=ih:color=black@0.8:t=fill,drawbox=x=iw/2:y=0:w=iw/30:h=ih:color=black@0.8:t=fill,drawbox=x=2*iw/3:y=0:w=iw/30:h=ih:color=black@0.8:t=fill,drawbox=x=5*iw/6:y=0:w=iw/30:h=ih:color=black@0.8:t=fill','-c:v','png','-f','image2pipe'],
    hdvideo:['-t','20','-vf',"scale=w='min(iw*2,1280)':h='min(ih*2,1280)':force_original_aspect_ratio=decrease:force_divisible_by=2,unsharp=5:5:0.45",'-c:v','libx264','-preset','veryfast','-crf','24','-c:a','aac','-b:a','96k','-movflags','frag_keyframe+empty_moov','-f','mp4'],
    compress:['-t','30','-vf','scale=640:640:force_original_aspect_ratio=decrease:force_divisible_by=2','-c:v','libx264','-preset','veryfast','-crf','30','-c:a','aac','-b:a','64k','-movflags','frag_keyframe+empty_moov','-f','mp4'],
    tovideo:['-t','8','-vf','scale=640:640:force_original_aspect_ratio=decrease:force_divisible_by=2,tpad=stop_mode=clone:stop_duration=2,fps=15','-an','-c:v','libx264','-pix_fmt','yuv420p','-preset','veryfast','-movflags','frag_keyframe+empty_moov','-f','mp4']
  };
  for(const [name,filter] of Object.entries(audioEffects))variants[name]=['-t','45','-vn','-af','aresample=44100,'+filter+',aresample=44100,alimiter=limit=0.8:level=0','-c:a','libmp3lame','-b:a','96k','-f','mp3'];
  for(const [name,filter] of Object.entries(imageEffects))variants[name]=['-frames:v','1','-vf',filter,'-c:v','png','-f','image2pipe'];
  if(!Object.hasOwn(variants,kind))throw Error('Unknown conversion.');
  return new Promise((resolve,reject)=>{
    const inputBound=Object.hasOwn(audioEffects,kind)?['-t','30']:kind==='tovideo'?['-t','6']:[];
    const child=spawn(config.ffmpeg,['-hide_banner','-loglevel','error','-nostdin','-protocol_whitelist','pipe','-threads','1','-filter_threads','1',...inputBound,'-i','pipe:0',...variants[kind],'-threads','1','pipe:1'],{stdio:['pipe','pipe','pipe'],shell:false,windowsHide:true});
    const output=[];let total=0,finished=false;const fail=err=>{if(finished)return;finished=true;clearTimeout(timer);child.kill('SIGKILL');reject(err);};
    const timer=setTimeout(()=>fail(Error('Media processing timed out.')),20000);timer.unref?.();
    child.on('error',()=>fail(Error('FFmpeg is unavailable. Install FFmpeg on the host.')));
    child.stdout.on('data',chunk=>{total+=chunk.length;if(total>config.maxMedia)fail(Error('Converted media exceeds the size limit.'));else output.push(chunk);});
    child.stderr.resume();child.stdin.on('error',()=>{});child.stdin.end(input);
    child.on('close',code=>{if(finished)return;if(code!==0||!total)return fail(Error('FFmpeg could not process this media.'));finished=true;clearTimeout(timer);resolve(Buffer.concat(output,total));});
  });
}
