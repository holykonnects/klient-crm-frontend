import fs from 'node:fs';
import path from 'node:path';
import { downloadQuotationImage } from './quotationImages.js';

const INK='#182336', BLUE='#163f76', BORDER='#b8c4d4', PALE='#eaf1fa';
const PAD=6, BODY=10.5, LINE=14;
const text=v=>String(v??'').replace(/₹\s*/g,'INR ').trim();
const number=v=>Number(String(v??'').replace(/[,₹%\s]/g,''))||0;
export const printMoney=v=>'INR '+number(v).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});
const fontFor=f=>f?.bold&&f?.italic?'Helvetica-BoldOblique':f?.bold?'Helvetica-Bold':f?.italic?'Helvetica-Oblique':'Helvetica';
export const PRINT_MARGIN=30;

export function quotationPrintColumns(pageWidth, landscape=false){
  const width=pageWidth-PRINT_MARGIN*2;
  const cols=landscape ? [32,113,91,0,43,55,76,77] : [27,69,66,0,34,41,68,76];
  cols[3]=width-cols.reduce((a,b)=>a+b,0);
  return ['No.','Item','Image','Description','Unit','Qty','Unit price','Amount'].map((label,i)=>({label,width:cols[i]}));
}
export function quotationImageBox(imageWidth,imageHeight,cellWidth,cellHeight,padding=PAD){
  const w=Math.max(0,cellWidth-padding*2),h=Math.max(0,cellHeight-padding*2);
  if(!(imageWidth>0&&imageHeight>0&&w>0&&h>0))return null;
  const scale=Math.min(w/imageWidth,h/imageHeight);
  const width=imageWidth*scale,height=imageHeight*scale;
  return {width,height,x:(cellWidth-width)/2,y:(cellHeight-height)/2};
}

// Preserve rich-text runs across line and page boundaries. Long tokens are
// wrapped character-by-character rather than clipped or scaled illegibly.
function wrapRich(doc, content, width, size=BODY){
  const value=String(content?.text??content??'');
  const runs=content?.runs||[];
  let lines=[],line=[],used=0,start=0,current={};
  const push=()=>{lines.push(line);line=[];used=0;};
  const add=(char,format)=>{
    doc.font(fontFor(format)).fontSize(size);
    const w=doc.widthOfString(char);
    if(used+w>width&&line.length)push();
    if(!line.length&&char===' ')return;
    const prev=line.at(-1);
    if(prev&&prev.format.bold===format.bold&&prev.format.italic===format.italic&&prev.format.underline===format.underline){
      prev.text+=char;prev.width+=w;
    }else line.push({text:char,width:w,format});
    used+=w;
  };
  // Keep full words together where possible; individual long tokens wrap.
  const tokens=value.match(/\n|[^\S\n]+|[^\s]+/g)||[];
  for(const token of tokens){
    if(token==='\n'){push();start+=1;continue;}
    const pieces=[...token];let pos=start;
    const formats=pieces.map(char=>{
      let format={};
      for(const run of runs){if(run.startIndex<=pos)format=run.format||{};else break;}
      pos+=char.length;return format;
    });
    let tokenWidth=0;
    for(let i=0;i<pieces.length;i++){doc.font(fontFor(formats[i])).fontSize(size);tokenWidth+=doc.widthOfString(pieces[i]);}
    if(!/^\s+$/.test(token)&&used+tokenWidth>width&&tokenWidth<=width&&line.length)push();
    for(let i=0;i<pieces.length;i++)add(pieces[i],formats[i]);
    start+=token.length;
  }
  if(line.length||!lines.length)push();
  return lines;
}
function drawLines(doc,lines,x,y,width,{size=BODY,lineHeight=LINE,align='left',color=INK,bold=false}={}){
  lines.forEach((line,index)=>{
    const used=line.reduce((sum,span)=>sum+span.width,0);
    let cursor=x+(align==='right'?Math.max(0,width-used):align==='center'?Math.max(0,(width-used)/2):0);
    for(const span of line){
      const f=bold?{...span.format,bold:true}:span.format;
      doc.font(fontFor(f)).fontSize(size).fillColor(color).text(span.text,cursor,y+lineHeight*index,{lineBreak:false,underline:!!f.underline});
      cursor+=span.width;
    }
  });
}
function simple(v,bold=false){return {text:text(v),runs:bold?[{startIndex:0,format:{bold:true}}]:[]};}
function cell(doc,x,y,w,h,fill='#fff'){
  doc.save().lineWidth(.55).rect(x,y,w,h).fillAndStroke(fill,BORDER).restore();
}
function imageSource(image){return Buffer.isBuffer(image)?image:image?.body;}
async function collectImages(items,download){
  const unique=[...new Set(items.map(row=>row.imageUrl).filter(Boolean))],result=new Map();
  let cursor=0;
  async function worker(){while(cursor<unique.length){const url=unique[cursor++];try{
    const data=imageSource(await download(url));if(!data?.length)throw new Error('empty image');
    result.set(url,data);
  }catch(error){const row=items.find(item=>item.imageUrl===url);throw new Error('Cannot print the image for '+(row.displayItem||row.itemCode||'item')+': '+error.message);}}}
  await Promise.all(Array.from({length:Math.min(6,unique.length)},worker));
  return result;
}

/** Responsive A4 PDF. Keep the existing per-line values, rich text, and
 * commercial totals from the prepared New Template working copy. */
export async function renderQuotationPrint({payload={},items=[],details={},richCell,download=downloadQuotationImage}={}){
  const {default:PDFDocument}=await import('pdfkit');
  if(!items.length)throw new Error('Add at least one quotation item before printing.');
  const images=await collectImages(items,download);
  const landscape=payload.meta?.layout==='landscape', meta=payload.meta||{};
  const doc=new PDFDocument({size:'A4',layout:landscape?'landscape':'portrait',margin:PRINT_MARGIN,autoFirstPage:false,bufferPages:true,info:{Title:text(meta.quotationTitle||'Rido Quotation'),Author:'Rido Sports'}});
  const chunks=[];const completed=new Promise((resolve,reject)=>{doc.on('data',chunk=>chunks.push(chunk));doc.on('end',()=>resolve(Buffer.concat(chunks)));doc.on('error',reject);});
  let y=PRINT_MARGIN,cols,width,bottom,pageIndex=0,tableTop=0;
  const logo=path.join(process.cwd(),'public','assets','rido-sports-logo.png');
  function paragraph(value,{size=BODY,lineHeight=LINE,bold=false,color=INK,align='left'}={}){
    const rich=typeof value==='object'?value:simple(value,bold);
    const lines=wrapRich(doc,rich,width,size);
    for(let i=0;i<lines.length;){
      if(y+lineHeight>bottom)newPage(false);
      const count=Math.min(lines.length-i,Math.max(1,Math.floor((bottom-y)/lineHeight)));
      drawLines(doc,lines.slice(i,i+count),PRINT_MARGIN,y,width,{size,lineHeight,color,align});y+=count*lineHeight;i+=count;
    }
  }
  function tableHeader(){
    let x=PRINT_MARGIN;
    const padFor=i=>[0,4,5].includes(i)?4:PAD;
    const head=cols.map((col,i)=>wrapRich(doc,simple(col.label,true),col.width-2*padFor(i),10));
    const height=Math.max(31,...head.map(lines=>lines.length*13+2*PAD));
    if(y+height>bottom)newPage(false);
    cols.forEach((col,index)=>{cell(doc,x,y,col.width,height,BLUE);drawLines(doc,head[index],x+padFor(index),y+PAD,col.width-padFor(index)*2,{size:10,lineHeight:13,align:'center',color:'#fff'});x+=col.width;});
    y+=height;tableTop=y;
  }
  function newPage(withTable=false){
    doc.addPage();pageIndex++;
    width=doc.page.width-PRINT_MARGIN*2;
    bottom=doc.page.height-PRINT_MARGIN-16;
    cols=quotationPrintColumns(doc.page.width,landscape);
    y=PRINT_MARGIN;
    if(pageIndex===1){
      // Company details come from the actual template, not hard-coded private values.
      const header=details.header?.length?details.header:['Rido Sports'];
      const logoWidth=112,logoHeight=54;
      if(fs.existsSync(logo)){doc.image(logo,PRINT_MARGIN+width-logoWidth,y,{fit:[logoWidth,logoHeight],align:'right',valign:'top'});}
      const textWidth=width-logoWidth-18;
      let hy=y;
      for(let i=0;i<header.length;i++){
        const size=i===0?13:10.5, lh=i===0?17:13.5;
        const lines=wrapRich(doc,simple(header[i],i===0),textWidth,size);
        drawLines(doc,lines,PRINT_MARGIN,hy,textWidth,{size,lineHeight:lh});hy+=lines.length*lh;
      }
      y=Math.max(hy,y+logoHeight)+9;
      doc.save().lineWidth(.6).moveTo(PRINT_MARGIN,y).lineTo(PRINT_MARGIN+width,y).stroke(BORDER).restore();y+=8;
      paragraph('QUOTATION',{size:16,lineHeight:21,bold:true,color:BLUE});
      if(meta.quotationTitle||meta.projectName)paragraph(meta.quotationTitle||meta.projectName,{bold:true});
      const identity=[['Quotation No.',meta.quotationNo],['Date',meta.dateISO],['To',meta.clientName],['Company / Project',meta.projectName],['Email',meta.clientEmail],['Billing address',meta.clientBillingAddress],['GST number',meta.clientGstNumber]].filter(([,v])=>text(v));
      for(const [name,value] of identity){paragraph(name+': '+value);}
      y+=8;
    }else{
      paragraph('QUOTATION · '+text(meta.quotationNo||meta.quotationTitle||meta.clientName||'Rido Sports'),{size:11,lineHeight:16,bold:true,color:BLUE});
      y+=5;
    }
    if(withTable)tableHeader();
  }
  function drawRow(row,index){
    const rate=row.rateOverride!=null&&row.rateOverride!==''?number(row.rateOverride):number(row.rate);
    const qty=number(row.qty);
    const itemText=text(row.displayItem||row.libraryItem||row.itemCode||row.item);
    const d=richCell ? richCell(row.descHtml,row.descOverride||row.description||row.desc) : {userEnteredValue:{stringValue:text(row.descOverride||row.description||row.desc)},textFormatRuns:[]};
    // Rich runs are from the same existing template parser. Currency replacement
    // is only necessary in amount cells, not in technical descriptions.
    const cells=[simple(index+1),simple(itemText,true),simple(''),{text:d.userEnteredValue.stringValue,runs:d.textFormatRuns||[]},simple(row.unit),simple(qty),simple(printMoney(rate)),simple(printMoney(qty*rate),true)];
    const padFor=i=>[0,4,5].includes(i)?4:PAD;
    const lines=cells.map((content,i)=>wrapRich(doc,content,cols[i].width-2*padFor(i)));
    const totalLines=Math.max(1,...lines.map(x=>x.length));
    const photo=images.get(row.imageUrl);
    let image=null;
    if(photo){
      try{image=doc.openImage(photo);}catch(error){throw new Error('Cannot print photo for '+itemText+': choose a supported PNG or JPEG.');}
    }
    const minPhotoHeight=image?Math.min(100,cols[2].width+12):0;
    const fullHeight=Math.max(32,totalLines*LINE+2*PAD,minPhotoHeight);
    // Keep short rows together; split long ones if their content cannot fit a page.
    const continuationSpace=doc.page.height-PRINT_MARGIN*2-16-52;
    if(y+fullHeight>bottom&&fullHeight<=Math.min(240,continuationSpace)&&y>tableTop)newPage(true);
    let offset=0;
    while(offset<totalLines){
      const first=offset===0,minHeight=first?Math.max(32,minPhotoHeight):32;
      if(bottom-y<minHeight||bottom-y<2*PAD+LINE)newPage(true);
      const available=bottom-y;
      const take=Math.max(1,Math.min(totalLines-offset,Math.floor((available-2*PAD)/LINE)));
      const height=Math.max(minHeight,take*LINE+2*PAD);
      let x=PRINT_MARGIN;
      for(let i=0;i<cols.length;i++){
        const w=cols[i].width;
        cell(doc,x,y,w,height);
        const part=!first&&i===0 ? wrapRich(doc,simple(String(index+1)+'*'),w-2*padFor(i)) : lines[i].slice(offset,offset+take);
        drawLines(doc,part,x+padFor(i),y+PAD,w-2*padFor(i),{align:i===0||i===4?'center':i>=5?'right':'left'});
        if(i===2&&first&&image){
          const box=quotationImageBox(image.width,image.height,w,Math.min(height,112),PAD);
          if(box)doc.image(image,x+box.x,y+(height-Math.min(height,112))/2+box.y,{width:box.width,height:box.height});
        }
        x+=w;
      }
      y+=height;offset+=take;
      if(offset<totalLines)newPage(true);
    }
  }
  newPage(true);
  items.forEach(drawRow);
  // Totals read from the prepared sheet and remain visually adjacent even on
  // multipage quotes; don't duplicate or accidentally change taxing formulas.
  const totals=details.totals||[];
  if(totals.length){
    y+=8;
    const labelWidth=width*.67,valueWidth=width-labelWidth;
    for(const [rawLabel,rawPercent,rawAmount] of totals){
      const label=text(rawLabel)+(text(rawPercent)?' '+text(rawPercent):'');
      const final=/grand total/i.test(label);
      const leftLines=wrapRich(doc,simple(label,final),labelWidth-PAD*2);
      const rightLines=wrapRich(doc,simple(rawAmount,final),valueWidth-PAD*2);
      const totalLines=Math.max(leftLines.length,rightLines.length);
      let offset=0;
      while(offset<totalLines){
        if(bottom-y<28)newPage(false);
        const take=Math.max(1,Math.min(totalLines-offset,Math.floor((bottom-y-2*PAD)/LINE)));
        const rowHeight=Math.max(28,take*LINE+2*PAD);
        cell(doc,PRINT_MARGIN,y,labelWidth,rowHeight,final?PALE:'#fff');
        cell(doc,PRINT_MARGIN+labelWidth,y,valueWidth,rowHeight,final?PALE:'#fff');
        drawLines(doc,leftLines.slice(offset,offset+take),PRINT_MARGIN+PAD,y+PAD,labelWidth-2*PAD);
        drawLines(doc,rightLines.slice(offset,offset+take),PRINT_MARGIN+labelWidth+PAD,y+PAD,valueWidth-2*PAD,{align:'right'});
        y+=rowHeight;offset+=take;
        if(offset<totalLines)newPage(false);
      }
    }
  }
  const terms=(meta.termsAndConditions||[]).filter(Boolean);
  if(terms.length){
    y+=12;if(y+36>bottom)newPage(false);
    paragraph('Terms & Conditions: '+text(meta.tcType||'Selected terms'),{size:12,lineHeight:17,bold:true,color:BLUE});y+=4;
    terms.forEach((term,index)=>{
      const rc=richCell?richCell(term,term):{userEnteredValue:{stringValue:text(term)},textFormatRuns:[]};
      const prefix=(index+1)+'. ';
      paragraph({text:prefix+rc.userEnteredValue.stringValue,runs:(rc.textFormatRuns||[]).map(run=>({...run,startIndex:run.startIndex+prefix.length}))});y+=5;
    });
  }
  if(details.footer?.length){y+=12;for(const block of details.footer){paragraph(block);y+=5;}}
  const pages=doc.bufferedPageRange();
  for(let i=pages.start;i<pages.start+pages.count;i++){
    doc.switchToPage(i);doc.font('Helvetica').fontSize(9).fillColor('#526477').text('Page '+(i+1)+' of '+pages.count,PRINT_MARGIN,doc.page.height-PRINT_MARGIN-14, {width:doc.page.width-2*PRINT_MARGIN,align:'center',lineBreak:false});
  }
  doc.end();
  return completed;
}
