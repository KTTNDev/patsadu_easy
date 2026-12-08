"use server";
import {localFileWarnings,organizeAllLocalFiles} from "@/lib/local-dossiers";
import fs from "node:fs";
import path from "node:path";
import { requireUser } from "@/lib/auth";
import { storageConfig,setStorage,exportWorkspace,reportData } from "@/lib/storage";
import { listLegalReferences,uploadLegalReference } from "./legal-actions";
import { listDrafts, getSetting, setSetting } from "@/lib/db";
import { syncToDrive,verifyDriveFolder,uploadBackupFile,driveStatus } from "@/lib/drive";
export async function getStorage(){await requireUser();return {...storageConfig(),drive:driveStatus(),localFileWarnings:localFileWarnings()};}
export async function saveStorage(local:string,root:string,backup:string){await requireUser();if(path.resolve(local)!==path.resolve(storageConfig().localFolder))throw Error("ตำแหน่งแฟ้มเปลี่ยนแล้ว กรุณาโหลดตั้งค่าใหม่ หากต้องการย้ายให้ใช้ปุ่มเปลี่ยนโฟลเดอร์ข้อมูลทั้งชุด");const id=(v:string)=>v.match(/\/folders\/([\w-]+)/)?.[1]||v.trim();return setStorage(local,id(root),id(backup));}
export async function setLocalOutputFolder(folder:string,mirrorExisting=true){await requireUser();const trimmed=folder.trim();if(!trimmed)throw new Error("กรุณาระบุพาธโฟลเดอร์ปลายทาง");const current=storageConfig();const updated=setStorage(trimmed,current.driveRoot,current.backupRoot);for(const cfgKey of ["case_folder_mirror_config","procurement_folder_mirror_config"]){try{const raw=getSetting(cfgKey);const parsed=raw?JSON.parse(raw):{};setSetting(cfgKey,JSON.stringify({includeWord:true,includePdf:true,includeExternal:true,...parsed,targetFolder:updated.localFolder}));}catch{}}let mirrored=0,failed=0;if(mirrorExisting){const res=organizeAllLocalFiles();mirrored=res.filter(r=>r.ok).length;failed=res.filter(r=>!r.ok).length;}return {...updated,mirrored,failed};}
export async function exportLocal(){await requireUser();return exportWorkspace();}
export async function getReports(){await requireUser();return reportData();}
export async function checkDrive(){await requireUser();return verifyDriveFolder(storageConfig().driveRoot,false);}
export async function syncWorkspace(){await requireUser();const config=storageConfig();const folder=await verifyDriveFolder(config.driveRoot,false);const backupRoot=config.backupRoot||config.driveRoot;const backupFolder=backupRoot===config.driveRoot?folder:await verifyDriveFolder(backupRoot,false);const result:{name:string;ok:boolean;message:string}[]=[];
 for(const d of listDrafts().filter(d=>d.status==="reviewed"&&d.confidentiality==="ปกติ"&&d.syncedVersion!==d.version)){try{await syncToDrive(d.id,d.version);result.push({name:d.subject,ok:true,message:"PDF อัปโหลดแล้ว"});}catch(e){result.push({name:d.subject,ok:false,message:e instanceof Error?e.message:"อัปโหลดไม่สำเร็จ"});}}
 for(const law of (await listLegalReferences()).filter(x=>x.fileName&&!x.driveFileId)){try{await uploadLegalReference(law.id);result.push({name:law.title,ok:true,message:"อัปโหลด PDF แล้ว"});}catch(e){result.push({name:law.title,ok:false,message:e instanceof Error?e.message:"อัปโหลดไม่สำเร็จ"});}}
 const backup=exportWorkspace();for(const file of fs.readdirSync(backup.folder)){try{if(backupFolder.publicAccess===true)throw new Error("โฟลเดอร์สำรองเปิดให้สาธารณะเข้าถึง กรุณาเลือกโฟลเดอร์ส่วนตัว");await uploadBackupFile(path.join(backup.folder,file),backupRoot,path.basename(backup.folder),true);result.push({name:file,ok:true,message:"สำรองแล้ว"});}catch(e){result.push({name:file,ok:false,message:e instanceof Error?e.message:"สำรองไม่สำเร็จ"});}}
 return {result,localFolder:backup.folder,permissionsVerified:backupFolder.publicAccess===false};}

export async function exportDocumentPdfs(){await requireUser();const {renderPdf}=await import("@/lib/pdf");const {storeDocumentPdf}=await import("@/lib/storage");const result:{name:string;ok:boolean;message:string}[]=[];for(const d of listDrafts()){try{const file=storeDocumentPdf(d,await renderPdf(d));result.push({name:d.subject,ok:true,message:file});}catch(e){result.push({name:d.subject,ok:false,message:e instanceof Error?e.message:"สร้าง PDF ไม่สำเร็จ"});}}return result;}
