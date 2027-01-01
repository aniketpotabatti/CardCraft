import { Zip, ZipPassThrough } from "fflate";

// Images are already compressed. Stream their bytes without holding a second
// complete set of buffers while assembling the download.
export function createArchive() {
  const chunks:Blob[]=[];
  let failure:Error|undefined;
  const archive=new Zip((error,data)=>{
    if(error) failure=error;
    else if(data.length) chunks.push(new Blob([data as BlobPart]));
  });
  return {
    async add(path:string,blob:Blob,signal?:AbortSignal) {
      const entry=new ZipPassThrough(path);
      archive.add(entry);
      const reader=blob.stream().getReader();
      try {
        while(true) {
          signal?.throwIfAborted();
          const {done,value}=await reader.read();
          if(done) break;
          entry.push(value);
          if(failure) throw failure;
        }
        entry.push(new Uint8Array(),true);
      } finally { reader.releaseLock(); }
    },
    finish() {
      archive.end();
      if(failure) throw failure;
      return new Blob(chunks,{type:"application/zip"});
    },
    terminate:()=>archive.terminate(),
  };
}
