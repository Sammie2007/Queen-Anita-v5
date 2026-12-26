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
    compress:['-t','30','-vf','scale=640:640:force_original_aspect_ratio=decrease:force_divisible_by=2','-c:v','libx264','-preset','veryfast','-crf','30','-c:a','aac','-b:a','64k','-movflags','frag_keyframe+empty_moov','-f','mp4']
  };
  if(!Object.hasOwn(variants,kind))throw Error('Unknown conversion.');
  return new Promise((resolve,reject)=>{
    const child=spawn(config.ffmpeg,['-hide_banner','-loglevel','error','-nostdin','-protocol_whitelist','pipe','-threads','1','-filter_threads','1','-i','pipe:0',...variants[kind],'-threads','1','pipe:1'],{stdio:['pipe','pipe','pipe'],shell:false,windowsHide:true});
    const output=[];let total=0,finished=false;const fail=err=>{if(finished)return;finished=true;clearTimeout(timer);child.kill('SIGKILL');reject(err);};
    const timer=setTimeout(()=>fail(Error('Media processing timed out.')),20000);timer.unref?.();
    child.on('error',()=>fail(Error('FFmpeg is unavailable. Install FFmpeg on the host.')));
    child.stdout.on('data',chunk=>{total+=chunk.length;if(total>config.maxMedia)fail(Error('Converted media exceeds the size limit.'));else output.push(chunk);});
    child.stderr.resume();child.stdin.on('error',()=>{});child.stdin.end(input);
    child.on('close',code=>{if(finished)return;if(code!==0||!total)return fail(Error('FFmpeg could not process this media.'));finished=true;clearTimeout(timer);resolve(Buffer.concat(output,total));});
  });
}
