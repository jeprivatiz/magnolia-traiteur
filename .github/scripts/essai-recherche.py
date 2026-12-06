import subprocess
print(subprocess.run(['node','-e','''
const S=require("./server/stocks");const P=require("./server/photos-fournisseurs").creer(S);
(async()=>{
 for (const n of ["Mini bagel légumes du soleil","Mini bagels fromage saumon","Samosa poulet Bombay","Brochette italienne","Mini bagel","Accras de morue"]) console.log("G",n,"→",JSON.stringify(await P.gourmanding(n)));
 for (const n of ["Plateau Macarons Barista","Macarons Barista","Mini croque jambon truffe","Plateau Pain surprise","Coca-Cola 1,5 L","Château Minuty Prestige rosé","Cristaline eau de source 1,5 L","Saveurs des régions canapés","Petits fours Mirlitons"]) console.log("M",n,"→",JSON.stringify(await P.metro(n)));
})();'''],capture_output=True,text=True).stdout)
