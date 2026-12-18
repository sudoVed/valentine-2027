// Decode the reversible temporal + neighboring-vertex predictor.
// The decoded Int16 values are exactly the original Blender samples.
export function decodePoseBytes(buffer){
 const h=new Uint8Array(buffer);
 const compressed=h[0]===87&&h[1]===87&&h[2]===69&&h[3]===49; // WWE1
 if(!compressed)return new Int16Array(buffer);
 const stride=new DataView(buffer).getUint32(4,true);
 const samples=new Int16Array(buffer,8);
 if(!stride||stride%3||samples.length%stride)throw new Error('Invalid plant poses');
 for(let f=0;f<samples.length;f+=stride)
  for(let j=f+3;j<f+stride;j++)samples[j]+=samples[j-3];
 for(let j=stride;j<samples.length;j++)samples[j]+=samples[j-stride];
 return samples;
}
