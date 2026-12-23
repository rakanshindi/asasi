/* قراءة باركود الفاتورة لصفحة العقارات (نفس قراءة أساسي) */
window.INVQR=(()=>{
const OWN_VAT='312386477700003';
const latD=v=>String(v||'').replace(/[٠-٩]/g,d=>d.charCodeAt(0)-1632).replace(/[۰-۹]/g,d=>d.charCodeAt(0)-1776);
/* تاريخ الفاتورة من الباركود زي ما هو مكتوب فيها */
function qrDate(t){t=latD(t||'').trim();let m=/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/.exec(t),y,o,d;if(m)[,y,o,d]=m;else if(m=/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4})/.exec(t))[,d,o,y]=m;else return'';
 const r=y+'-'+o.padStart(2,'0')+'-'+d.padStart(2,'0'),z=new Date(r+'T00:00:00Z');return !isNaN(z)&&z.toISOString().slice(0,10)===r&&y>=2018&&z<=Date.now()+864e5?r:''}
function parseZatcaQR(data){
 try{const bin=atob(String(data).trim()),bytes=Uint8Array.from(bin,c=>c.charCodeAt(0)),dec=new TextDecoder('utf-8'),tags={};let i=0;
  while(i+2<=bytes.length){const tag=bytes[i],len=bytes[i+1];if(i+2+len>bytes.length)break;if(tag>=1&&tag<=5)tags[tag]=dec.decode(bytes.slice(i+2,i+2+len));i+=2+len}
  const vatNo=latD(tags[2]||'').replace(/\D/g,'');
  if(vatNo.length===15)return{own:vatNo===OWN_VAT,date:qrDate(tags[3]),vatAmt:tags[5]===undefined||!latD(tags[5]).trim()?null:Number(latD(tags[5]).replace(/[^\d.]/g,''))||0,seller:(tags[1]||'').trim(),vatNo,total:Number(latD(tags[4]||'').replace(/[^\d.]/g,''))||0,time:(tags[3]||'').trim()};
 }catch(_){}
 return null;
}
async function scanQR(img){
 try{if('BarcodeDetector' in window){const bd=new BarcodeDetector({formats:['qr_code']}),c=(await bd.detect(img)).find(x=>x.rawValue);if(c)return c.rawValue}}catch(_){}
 if(typeof jsQR==='undefined')return null;
 const W=img.naturalWidth||img.width,H=img.naturalHeight||img.height,cv=document.createElement('canvas'),ctx=cv.getContext('2d',{willReadFrequently:true});
 const tr=(x,y,w,h,mx)=>{const sc=Math.min(1.5,mx/Math.max(w,h));cv.width=Math.max(1,Math.round(w*sc));cv.height=Math.max(1,Math.round(h*sc));ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';ctx.drawImage(img,x,y,w,h,0,0,cv.width,cv.height);const d=ctx.getImageData(0,0,cv.width,cv.height),r=jsQR(d.data,d.width,d.height,{inversionAttempts:'attemptBoth'});return r&&r.data?r.data:null};
 let r=tr(0,0,W,H,1600);if(r)return r;if(Math.max(W,H)>1600){r=tr(0,0,W,H,3000);if(r)return r}
 for(const n of [2,3]){const w=Math.min(W,Math.ceil(W/n*1.4)),h=Math.min(H,Math.ceil(H/n*1.4));
  for(let gy=0;gy<n;gy++)for(let gx=0;gx<n;gx++){const x=Math.min(W-w,Math.max(0,Math.round(gx*W/n-(w-W/n)/2))),y=Math.min(H-h,Math.max(0,Math.round(gy*H/n-(h-H/n)/2)));r=tr(Math.max(0,x),Math.max(0,y),w,h,2200);if(r)return r}}
 return null;
}
const ldImg=src=>new Promise((res,rej)=>{const i=new Image();i.onload=()=>res(i);i.onerror=rej;i.src=src});
async function qrFromFile(file){const u=URL.createObjectURL(file);try{const d=await scanQR(await ldImg(u));return d?parseZatcaQR(d):null}catch(_){return null}finally{URL.revokeObjectURL(u)}}
const PDFV='3.11.174';let pdfjsP=null;
function loadPdfJs(){if(window.pdfjsLib)return Promise.resolve(window.pdfjsLib);if(pdfjsP)return pdfjsP;
 pdfjsP=new Promise((res,rej)=>{const s=document.createElement('script');s.src=`https://cdn.jsdelivr.net/npm/pdfjs-dist@${PDFV}/build/pdf.min.js`;s.onload=()=>{if(!window.pdfjsLib)return rej(new Error('pdfjs'));pdfjsLib.GlobalWorkerOptions.workerSrc=`https://cdn.jsdelivr.net/npm/pdfjs-dist@${PDFV}/build/pdf.worker.min.js`;res(pdfjsLib)};s.onerror=()=>{pdfjsP=null;rej(new Error('pdfjs'))};document.head.appendChild(s)});return pdfjsP}
const isPdfF=f=>f&&(f.type==='application/pdf'||/\.pdf$/i.test(f.name||''));
const cvBlob=(cv,t,q)=>new Promise((res,rej)=>cv.toBlob(b=>b?res(b):rej(new Error('blob')),t,q));
async function pdfToImg(file){
 const lib=await loadPdfJs(),pdf=await lib.getDocument({data:new Uint8Array(await file.arrayBuffer())}).promise,n=Math.min(pdf.numPages,3),pages=[];let qr=null;
 for(let i=1;i<=n;i++){const pg=await pdf.getPage(i),b=pg.getViewport({scale:1}),vp=pg.getViewport({scale:Math.min(3,1600/b.width)}),cv=document.createElement('canvas');cv.width=Math.round(vp.width);cv.height=Math.round(vp.height);const c=cv.getContext('2d');c.fillStyle='#fff';c.fillRect(0,0,cv.width,cv.height);await pg.render({canvasContext:c,viewport:vp}).promise;if(!qr){try{const d=await scanQR(cv);if(d)qr=parseZatcaQR(d)}catch(_){}}pages.push(cv)}
 const W=Math.max(...pages.map(c=>c.width)),H=pages.reduce((t,c)=>t+c.height,0)+(pages.length-1)*12,o=document.createElement('canvas');o.width=W;o.height=H;const oc=o.getContext('2d');oc.fillStyle='#ddd';oc.fillRect(0,0,W,H);const pb=[];if(n>1)for(const c of pages)pb.push(await cvBlob(c,'image/jpeg',0.92));/* كل صفحة لحالها للذكاء الاصطناعي */let y=0;for(const c of pages){oc.drawImage(c,0,y);y+=c.height+12;c.width=c.height=0}
 const blob=await cvBlob(o,'image/jpeg',0.92);o.width=o.height=0;if(pb.length)blob.pages=pb;try{pdf.destroy()}catch(_){}return{blob,qr};
}
return{scan:async f=>{if(isPdfF(f)){const r=await pdfToImg(f);return{qr:r.qr,img:r.blob}}return{qr:await qrFromFile(f),img:f}},read:async f=>isPdfF(f)?(await pdfToImg(f)).qr:qrFromFile(f)}
})();
