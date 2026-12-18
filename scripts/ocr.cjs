const {createWorker} = require("tesseract.js");
const {langPath} = require("@tesseract.js-data/eng");
(async()=>{
 const w=await createWorker('eng',1,{langPath,cacheMethod:'none'});
 try{const {data}=await w.recognize(process.argv[2]);process.stdout.write(data.text)}
 finally{await w.terminate()}
})().catch(()=>process.exit(1));
