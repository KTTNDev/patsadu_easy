"use client";
import {notifyCoreDraftSaved} from '@/lib/core-draft-events';
import {isBackgroundSyncRunning} from '@/lib/sync-status-store';
import {useSaveShortcut} from '@/lib/save-shortcut';

import {DocumentSourcePanel} from './document-source-panel';
const WordImportDialog=dynamic(()=>import('./word-import-dialog').then(m=>m.WordImportDialog));
import {SettingsSections} from "./settings-sections";
import {Workdesk} from "./workdesk";
import {TaskAlertBell} from "./task-alert-bell";
import {ActionSearch} from './action-search';
import {homeCanvasStyle} from "@/lib/home-canvas";
import {WorkspacePageNavigation,useWorkspaceLocation,useWorkspaceFullscreen} from "./workspace-page-navigation";
import {headerAppearanceStyle,type HeaderTarget,type HomeLayoutSnapshot} from '@/lib/home-layout';
import type {CSSProperties} from 'react';
const HomeLayoutSettings=dynamic(()=>import('./home-layout-settings').then(module=>module.HomeLayoutSettings));
import {WorkspaceLoading} from "./workspace-loading";
import {EditorLayout, type EditorPaneMode} from "./editor-layout";
import {WorkspaceCommandPalette} from "./command/WorkspaceCommandPalette";
import {WorkspaceProgressBar} from "./ui/WorkspaceProgressBar";
import {SafeDeleteDialog} from "./ui/SafeDeleteDialog";
import {appConfirm} from "./ui/AppDialogProvider";
import {ExitQuoteModal} from "./exit-quote-modal";
import {CoreAiProofreadPanel} from "./core-ai-proofread-panel";
import {ChalongLoadingOverlay} from "./inventory/ChalongLoadingOverlay";
import {BackgroundActivityPill} from "./ui/BackgroundActivityPill";
import {toArabicDigits} from "@/lib/inventory/arabic-format";
import {getThaiDictionary} from '@/app/thai-dictionary-actions';
import {ThaiDictionaryManager} from './thai-dictionary-manager';
import { useCallback,useEffect,useRef,useState,useTransition } from "react";
import dynamic from "next/dynamic";
import {WorkspaceHeading} from "./workspace-ui";
import {WorkspaceNavigation,type WorkspaceView} from "./workspace-navigation";
import {workspaceCategories} from "@/lib/workspace-theme";
import { DocumentForm, DocumentFormNav, DocumentFormFlow } from "./document-form";
import { ArrowDownToLine,ArrowLeft,ArrowRight,BookOpen,Check,CheckCircle2,ChevronDown,ChevronRight,Cloud,Columns2,Eye,FileText,Files,FolderOpen,History,LayoutDashboard,LoaderCircle,LogOut,Menu,Plus,Printer,RefreshCw,Save,Search,Settings2,ShieldCheck,Sparkles,X } from "lucide-react";
import { documentSchema,newDraft,reviewIssues,canUploadUnnumberedDraft,statusLabels,thaiDate,documentYear,type Draft,type SavedDraft,type MinutesPartFilter } from "@/lib/document";
import { minutesPresetPatch } from "@/lib/minutes-presets";
import {fitAppendixImage,fitFloatingImage,sameOverlayContent} from "@/lib/floating-item";
import { documentSample } from "@/lib/document-samples";
import { groups,organizations,template,templates,type DocumentType } from "@/lib/templates";
import type { DocumentAssets } from "@/lib/render-document";
import type { CaseFolder } from "@/lib/cases/types";
import { saveDocument,deleteDocument,duplicateDocument,getDocuments,getHistory,saveOrganization,uploadDocument,logout } from "@/app/actions";

import { getAppendixImageSources } from "@/app/appendix-actions";
import type { OfficeItem } from "@/lib/office";
import type { Room, Booking } from "@/lib/booking";
import type { CalendarEvent } from "@/lib/calendar";

const AttachmentPreview=dynamic(()=>import("./attachment-editor").then(module=>module.AttachmentPreview));
const LegalReader=dynamic(()=>import("./writing-assistants").then(module=>module.LegalReader));
const DocumentDashboard=dynamic(()=>import("./document-dashboard").then(module=>module.DocumentDashboard),{loading:()=> <ChalongLoadingOverlay visible label="กำลังเปิดเอกสารของฉัน…"/>});
const RecoveryPanel=dynamic(()=>import("./recovery-panel").then(module=>module.RecoveryPanel));
const BudgetTransfers=dynamic(()=>import("./budget-transfers").then(module=>module.BudgetTransfers),{loading:()=> <ChalongLoadingOverlay visible label="กำลังโหลดระบบโอนงบประมาณ…"/>});
const CorrespondenceRegister=dynamic(()=>import("./correspondence-register").then(module=>module.CorrespondenceRegister),{loading:()=> <ChalongLoadingOverlay visible label="กำลังโหลดทะเบียนรับ–ส่ง…"/>});
const InventoryWorkspace=dynamic(()=>import("./inventory-workspace").then(module=>module.InventoryWorkspace),{loading:()=> <ChalongLoadingOverlay visible label="กำลังเปิดคลังพัสดุและครุภัณฑ์…"/>});
const CaseFolderListPage=dynamic(()=>import("./cases/CaseFolderListPage").then(module=>module.CaseFolderListPage),{loading:()=> <ChalongLoadingOverlay visible label="กำลังเปิดแฟ้มงานสารบรรณ…"/>});
const ProcurementWorkspace=dynamic(()=>import("./procurement-workspace").then(module=>module.ProcurementWorkspace),{loading:()=> <ChalongLoadingOverlay visible label="กำลังเปิดระบบจัดซื้อจัดจ้าง…"/>});
const PlanPacksWorkspace=dynamic(()=>import("./plan-packs/PlanPacksWorkspace").then(module=>module.PlanPacksWorkspace),{loading:()=> <ChalongLoadingOverlay visible label="กำลังเปิดงานแผนพัฒนาท้องถิ่น…"/>});
const SpendingPlansWorkspace=dynamic(()=>import("./spending-plans/SpendingPlansWorkspace").then(module=>module.SpendingPlansWorkspace),{loading:()=> <ChalongLoadingOverlay visible label="กำลังเปิดแผนการใช้จ่ายเงินรวม…"/>});
const OfficeWorkspace=dynamic(()=>import("./office-workspace").then(module=>module.OfficeWorkspace),{loading:()=> <ChalongLoadingOverlay visible label="กำลังโหลดงานธุรการ…"/>});
const MeetingBookings=dynamic(()=>import("./meeting-bookings").then(module=>module.MeetingBookings),{loading:()=> <ChalongLoadingOverlay visible label="กำลังโหลดระบบจองห้องประชุม…"/>});
const WorkCalendar=dynamic(()=>import("./work-calendar").then(module=>module.WorkCalendar),{loading:()=> <ChalongLoadingOverlay visible label="กำลังโหลดปฏิทินงาน…"/>});
const LawLibrary=dynamic(()=>import("./law-library").then(module=>module.LawLibrary),{loading:()=> <ChalongLoadingOverlay visible label="กำลังเปิดคลังกฎหมาย…"/>});
const TemplateReference=dynamic(()=>import("./template-reference").then(module=>module.TemplateReference));
const SetupReadiness=dynamic(()=>import("./setup-readiness").then(module=>module.SetupReadiness));
const StorageSettings=dynamic(()=>import("./system-center").then(module=>module.StorageSettings),{loading:()=> <ChalongLoadingOverlay visible label="กำลังโหลดที่เก็บและสำรองข้อมูล…"/>});
const ReportsDashboard=dynamic(()=>import("./system-center").then(module=>module.ReportsDashboard),{loading:()=> <ChalongLoadingOverlay visible label="กำลังโหลดรายงานระบบ…"/>});
const TemplateGallery=dynamic(()=>import("./template-gallery").then(module=>module.TemplateGallery),{loading:()=> <ChalongLoadingOverlay visible label="กำลังเปิดแบบหนังสือราชการ…"/>});
const WorkspaceGuide=dynamic(()=>import("./workspace-guide").then(module=>module.WorkspaceGuide),{loading:()=> <ChalongLoadingOverlay visible label="กำลังเปิดคู่มือใช้งาน…"/>});

import {getOrganizationDirectory} from '@/app/organization-directory-actions';
import type {DirectoryOrganization} from '@/lib/organization-directory';
const OrganizationDirectoryManager=dynamic(()=>import('./organization-directory-manager').then(m=>m.OrganizationDirectoryManager));
type Organization=typeof organizations[number];
type View=WorkspaceView;
type Props={initialHomeLayout:HomeLayoutSnapshot;initialDirectory:DirectoryOrganization[];initialCalendar:CalendarEvent[];initialBookings:{rooms:Room[];bookings:Booking[]};initialOffice:OfficeItem[];initialDocuments:SavedDraft[];assets:DocumentAssets;drive:{configured:boolean;connected:boolean;email:string};local:boolean;initialView?:string;googleResult?:string;savedOrganization:Organization|null};
export function Workspace({initialHomeLayout,initialDirectory,initialCalendar,initialBookings,initialOffice,initialDocuments,assets:initialAssets,drive,local,initialView,googleResult,savedOrganization}:Props){
  const [homeLayout,setHomeLayout]=useState(initialHomeLayout),[homeLayoutDirty,setHomeLayoutDirty]=useState(false),[homeLayoutBusy,setHomeLayoutBusy]=useState(false);
  const [requestedTask,setRequestedTask]=useState<OfficeItem|null>(null);
  const [procurementDirty,setProcurementDirty]=useState(false),[procurementBusy,setProcurementBusy]=useState(false),[procurementReturn,setProcurementReturn]=useState<{caseId:string;docId?:string}|null>(null),[circularReturn,setCircularReturn]=useState<{caseId:string;docId?:string}|null>(null);
  const [planPacksDirty,setPlanPacksDirty]=useState(false),[planPacksBusy,setPlanPacksBusy]=useState(false),[planPackReturn,setPlanPackReturn]=useState<{packId:string;docRole?:'memo'|'form'}|null>(null);
  const [spendingPlansDirty,setSpendingPlansDirty]=useState(false),[spendingPlansBusy,setSpendingPlansBusy]=useState(false),[spendingPlanReturn,setSpendingPlanReturn]=useState<{planId:string;docKey?:string}|null>(null);
  const [caseFolderReturn,setCaseFolderReturn]=useState<{folderId:string;itemId?:string}|null>(null);
  const [activeCaseFolder,setActiveCaseFolder]=useState<CaseFolder|null>(null);
  const [officeItems,setOfficeItems]=useState(initialOffice),[workdeskDirty,setWorkdeskDirty]=useState(false),[workdeskBusy,setWorkdeskBusy]=useState(false);
  const [assets,setAssets]=useState(initialAssets),[dictionaryDirty,setDictionaryDirty]=useState(false),[dictionaryBusy,setDictionaryBusy]=useState(false);
  useEffect(()=>{let active=true;const refresh=()=>{getThaiDictionary().then(d=>{if(active)setAssets(a=>({...a,thaiTerms:d.keepTerms}));}).catch(()=>{});};window.addEventListener('sarabun-dictionary-change',refresh);window.addEventListener('focus',refresh);return()=>{active=false;window.removeEventListener('sarabun-dictionary-change',refresh);window.removeEventListener('focus',refresh);};},[]);
  const {view,setView,goBack,previousView}=useWorkspaceLocation(initialView==="cases"?"cases":initialView==="procurement"?"procurement":initialView==="plan-packs"?"plan-packs":initialView==="spending-plans"?"spending-plans":initialView==="dashboard"?"dashboard":initialView==="home"?"home":initialView==="templates"?"templates":initialView==="inventory"?"inventory":initialView==="laws"?"laws":initialView==="settings"?"settings":"home");
  const [documents,setDocuments]=useState(initialDocuments);
  const [wordImportOpen,setWordImportOpen]=useState(false);
  const [draft,setDraft]=useState<Draft>(newDraft()),[saved,setSaved]=useState<SavedDraft|null>(null),[baseline,setBaseline]=useState(JSON.stringify(newDraft()));
  const [minutesPart,setMinutesPart]=useState<MinutesPartFilter>("all");
  const [toast,setToast]=useState<{text:string;error?:boolean}|null>(null),[pending,startTransition]=useTransition(),[mobileNav,setMobileNav]=useState(false);
  const [sidebarCollapsed,setSidebarCollapsed]=useState(false);
  const [exitModalMode,setExitModalMode]=useState<'logout'|'quit'|null>(null);
  useEffect(()=>{
    const desktopApp=(window as unknown as {desktopApp?:{onRequestExit?:(cb:()=>void)=>()=>void}}).desktopApp;
    if(!desktopApp?.onRequestExit)return;
    return desktopApp.onRequestExit(()=>setExitModalMode('quit'));
  },[]);
  const [viewSwitchingLabel,setViewSwitchingLabel]=useState<string|null>(null);
  const viewSwitchTimer=useRef<number|null>(null);
  const triggerViewTransition=useCallback((next:View)=>{
    const labels:Partial<Record<View,string>>={
      home:"กำลังเปิดหน้าหลัก…",
      dashboard:"กำลังเปิดเอกสารของฉัน…",
      cases:"กำลังเปิดแฟ้มงานสารบรรณ…",
      procurement:"กำลังเปิดระบบจัดซื้อจัดจ้าง…",
      "plan-packs":"กำลังเปิดงานแผนพัฒนาท้องถิ่น…",
      "spending-plans":"กำลังเปิดแผนการใช้จ่ายเงินรวม…",
      inventory:"กำลังเปิดคลังพัสดุและครุภัณฑ์…",
      laws:"กำลังเปิดคลังกฎหมาย…",
      settings:"กำลังเปิดตั้งค่าระบบ…",
      templates:"กำลังเปิดแบบหนังสือราชการ…",
      editor:"กำลังเปิดหน้าจัดทำร่างหนังสือ…",
    };
    setViewSwitchingLabel(labels[next]||"กำลังโหลดหน้า…");
    if(viewSwitchTimer.current)window.clearTimeout(viewSwitchTimer.current);
    viewSwitchTimer.current=window.setTimeout(()=>setViewSwitchingLabel(null),280);
  },[]);
  useEffect(()=>()=>{if(viewSwitchTimer.current)window.clearTimeout(viewSwitchTimer.current)},[]);
  const [commandOpen,setCommandOpen]=useState(false);
  const [deleteDocTarget,setDeleteDocTarget]=useState<SavedDraft|null>(null);
  const [paneMode,setPaneMode]=useState<EditorPaneMode>("split");
  const {fullscreen,changing:fullscreenChanging,toggleFullscreen}=useWorkspaceFullscreen(message=>setToast({text:message,error:true}));
  useEffect(()=>{setMobileNav(fullscreen&&window.matchMedia("(max-width: 900px)").matches)},[fullscreen]);
  const focusWriting=paneMode==="form";
  const setFocusWriting=(v:boolean|((prev:boolean)=>boolean))=>{setPaneMode(prev=>{const next=typeof v==="function"?v(prev==="form"):v;return next?"form":"split";});};
  const [overlayTool,setOverlayTool]=useState<{id:string|null;placing:boolean}>({id:null,placing:false});
  const overlayToolRef=useRef(overlayTool);
  function setOverlayMode(id:string|null,placing=false){const tool={id,placing};overlayToolRef.current=tool;setOverlayTool(tool);frame.current?.contentWindow?.postMessage({source:"sarabun-overlay-tool",...tool},"*")}
  function placeSignature(id:string){setPaneMode("split");setOverlayMode(id,true);requestAnimationFrame(()=>document.querySelector(".preview-pane")?.scrollIntoView({behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth",block:"nearest"}))}

  useEffect(()=>{try{const stored=localStorage.getItem("sarabun:sidebar-collapsed");if(stored!==null)setSidebarCollapsed(stored==="true");}catch{}},[]);
  useEffect(()=>{
    const t=window.setTimeout(()=>{
      fetch('/api/settings/sqlite-backup',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'autoCheck'})}).catch(()=>{});
      fetch('/api/settings/line-reminders',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'autoCheck'})}).catch(()=>{});
    },6000);
    return()=>window.clearTimeout(t);
  },[]);
  const closeMobileNav=useCallback(()=>setMobileNav(false),[]);
  function toggleSidebar(){setSidebarCollapsed(value=>{const next=!value;try{localStorage.setItem("sarabun:sidebar-collapsed",String(next))}catch{}return next})}
  const saveRef=useRef<()=>void>(()=>{});
  useSaveShortcut(()=>{saveRef.current();}, view==="editor");
  useEffect(()=>{
    const onGlobalKey=(e:KeyboardEvent)=>{
      if((e.ctrlKey||e.metaKey)&&(e.code==="KeyK"||e.key.toLowerCase()==="k"||e.key==="า")){
        e.preventDefault();
        setCommandOpen(v=>!v);
        return;
      }
      if((e.ctrlKey||e.metaKey)&&(e.code==="Backslash"||e.key==="\\")){
        e.preventDefault();
        setPaneMode(m=>m==="split"?"form":m==="form"?"preview":"split");
        return;
      }
      const tag=(e.target as HTMLElement|null)?.tagName;
      if(e.key==="["&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&tag!=="INPUT"&&tag!=="TEXTAREA"&&tag!=="SELECT"){
        e.preventDefault();
        toggleSidebar();
      }
    };
    window.addEventListener("keydown",onGlobalKey);
    return()=>window.removeEventListener("keydown",onGlobalKey);
  },[view]);
  const [attachmentBusy,setAttachmentBusy]=useState(false);
  const busyRef=useRef(false);busyRef.current=pending||attachmentBusy;
  const [memoAnchorMm,setMemoAnchorMm]=useState<number|undefined>();
  const [missingOverlayPages,setMissingOverlayPages]=useState<number[]>([]);
  const [appendixSources,setAppendixSources]=useState<Record<string,string>>({});
  const [budgetDirty,setBudgetDirty]=useState(false);
  const [casesDirty,setCasesDirty]=useState(false),[casesBusy,setCasesBusy]=useState(false);
  const [inventoryDirty,setInventoryDirty]=useState(false),[inventoryBusy,setInventoryBusy]=useState(false);
  const [registerDirty,setRegisterDirty]=useState(false),[registerBusy,setRegisterBusy]=useState(false);
  const [recoveryKey,setRecoveryKey]=useState(0);
  const [zoom,setZoom]=useState(65),[pages,setPages]=useState(1),[previewHeight,setPreviewHeight]=useState(1123),[overflow,setOverflow]=useState(false),[ready,setReady]=useState(false),[previewError,setPreviewError]=useState(false),[frameKey,setFrameKey]=useState(0),[compactSignoff,setCompactSignoff]=useState(false);
  const [directory,setDirectory]=useState(initialDirectory),[directoryOpen,setDirectoryOpen]=useState(false),[directoryDirty,setDirectoryDirty]=useState(false),[directoryBusy,setDirectoryBusy]=useState(false);
  const directoryDialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{if(!directoryOpen)return;const previous=document.activeElement as HTMLElement|null;const dialog=directoryDialog.current;dialog?.showModal();return()=>{dialog?.close();previous?.focus();};},[directoryOpen]);
  useEffect(()=>{let live=true;const refresh=()=>{getOrganizationDirectory().then(rows=>{if(live)setDirectory(rows);}).catch(()=>{});};window.addEventListener('focus',refresh);return()=>{live=false;window.removeEventListener('focus',refresh);};},[]);
  async function closeDirectory(){if(directoryBusy)return;if(directoryDirty&&!(await appConfirm({title:'ปิดรายชื่อหน่วยงานโดยไม่บันทึก?',description:'มีการแก้ไขรายชื่อหน่วยงานที่ยังไม่ได้บันทึกค้างอยู่',warnings:['ข้อมูลที่แก้ไขค้างไว้จะถูกละทิ้ง'],variant:'warning',confirmLabel:'ปิดหน้าต่าง',cancelLabel:'อยู่แก้ไขต่อ'})))return;setDirectoryOpen(false);}
  const [organization,setOrganization]=useState<Organization>(savedOrganization||{name:"",department:"",address:"",phone:"",prefix:""});
  const [history,setHistory]=useState<{action:string;version:number;at:string}[]|null>(null),[sample,setSample]=useState(false);
  const frame=useRef<HTMLIFrameElement>(null),imageLoadRevision=useRef(0),previewRetries=useRef(0); const dirty=JSON.stringify(draft)!==baseline;
  const issues=reviewIssues(draft);
  const [allowUnnumberedDraft,setAllowUnnumberedDraft]=useState(false);
  useEffect(()=>setAllowUnnumberedDraft(false),[draft]);
  const unnumberedEligible=canUploadUnnumberedDraft(draft);
  const [previewDraft,setPreviewDraft]=useState(draft),[html,setHtml]=useState("");
  useEffect(()=>{
    const localPages=draft.copyMark==="สำเนาคู่ฉบับ"?Math.max(1,Math.floor(pages/2)):pages;
    if(ready&&sameOverlayContent(draft,previewDraft)&&[...draft.floatingItems,...previewDraft.floatingItems].every(item=>item.page<=localPages)&&[...draft.appendixImages,...previewDraft.appendixImages].every(item=>(item.page??1)<=localPages)){
      frame.current?.contentWindow?.postMessage({source:"sarabun-overlay-sync",items:draft.floatingItems.map(({id,page,xMm,yMm,widthMm})=>({id,page,xMm,yMm,widthMm}))},"*");frame.current?.contentWindow?.postMessage({source:"sarabun-appendix-sync",items:draft.appendixImages.map(({id,page,xMm,yMm,widthMm})=>({id,page,xMm,yMm,widthMm}))},"*");return;
    }
    setReady(false);setPreviewError(false);previewRetries.current=0;const timer=setTimeout(()=>setPreviewDraft(draft),300);return()=>clearTimeout(timer);
  },[draft]);
  useEffect(()=>{
    if(view!=="editor"){setHtml("");return;}
    let active=true;
    import("@/lib/render-document").then(({documentHtml})=>{
      if(active){
        setReady(false);setPreviewError(false);
        const caseContext=activeCaseFolder&&previewDraft.caseFolderSource?.caseId===activeCaseFolder.id?{folder:activeCaseFolder,draftsById:new Map(documents.map(d=>[d.id,d])),highlightBlanks:true}:undefined;
        setHtml(documentHtml(previewDraft,assets,appendixSources,{caseContext,minutesPart:previewDraft.type==="minutes"&&previewDraft.minutesPack.enabled?minutesPart:undefined}));
        setFrameKey(key=>key+1);
      }
    }).catch(()=>{
      if(active){setPreviewError(true);setToast({text:"สร้างตัวอย่างเอกสารไม่สำเร็จ กรุณากดโหลดตัวอย่างใหม่",error:true});}
    });
    return()=>{active=false;};
  },[view,previewDraft,assets,appendixSources,activeCaseFolder,documents,minutesPart]);
  useEffect(()=>{const handle=(event:MessageEvent)=>{
    if(event.source!==frame.current?.contentWindow)return;
    const message=event.data;
    if(message?.source==="sarabun-overlay-cancel"){setOverlayMode(null);return}
    if(message?.source==="sarabun-overlay-select"){if(typeof message.id==="string")setOverlayMode(message.id);return}
    if(message?.source==="sarabun-overlay-position"){
      if(busyRef.current)return;
      const {id,xMm,yMm,widthMm,page}=message;
      if(typeof id!=="string"||![xMm,yMm,widthMm,page].every(Number.isFinite)||!Number.isInteger(page)||page<1||page>100)return;
      setOverlayMode(id);
      setDraft(d=>{
        let changed=false;
        const floatingItems=d.floatingItems.map(item=>{
          if(item.id!==id)return item;
          const next=item.kind==="image"?fitFloatingImage(item,{xMm,yMm,widthMm,page}):{...item,xMm:Math.max(0,Math.min(195,xMm)),yMm:Math.max(0,Math.min(285,yMm)),page};
          if(next.xMm!==item.xMm||next.yMm!==item.yMm||next.widthMm!==item.widthMm||next.page!==item.page)changed=true;
          return next;
        });
        return changed?{...d,status:"draft",floatingItems}:d;
      });return;
    }
    if(message?.source==="sarabun-appendix-position"){
      if(busyRef.current)return;
      const {id,xMm,yMm,widthMm,page,free}=message;
      if(typeof id!=="string"||!Number.isFinite(widthMm))return;
      if(free&&(![xMm,yMm,page].every(Number.isFinite)||!Number.isInteger(page)||page<1||page>100))return;
      setOverlayMode(id);
      setDraft(d=>{
        let changed=false;
        const appendixImages=d.appendixImages.map(item=>{
          if(item.id!==id)return item;
          const next=free?fitAppendixImage(item,{xMm,yMm,widthMm,page}):fitAppendixImage(item,{widthMm});
          if(next.xMm!==item.xMm||next.yMm!==item.yMm||next.widthMm!==item.widthMm||next.page!==item.page)changed=true;
          return next;
        });
        return changed?{...d,status:"draft",appendixImages}:d;
      });return;
    }
    if(message?.source!=="sarabun-preview")return;
    const valid=!message.error&&Number(message.pages)>0;
    if(valid){setMemoAnchorMm(Number.isFinite(message.memoAnchorMm)?message.memoAnchorMm:undefined);setPages(message.pages);setPreviewHeight(message.height||1123);setOverflow(!!message.overflow);setMissingOverlayPages(Array.isArray(message.missingOverlayPages)?message.missingOverlayPages:[]);setCompactSignoff(!!message.compactSignoff);}
    setPreviewError(!valid);setReady(valid);
  };window.addEventListener("message",handle);return()=>window.removeEventListener("message",handle)},[]);
  useEffect(()=>{if(ready){frame.current?.contentWindow?.postMessage({source:"sarabun-overlay-sync",items:draft.floatingItems.map(({id,page,xMm,yMm,widthMm})=>({id,page,xMm,yMm,widthMm}))},"*");frame.current?.contentWindow?.postMessage({source:"sarabun-appendix-sync",items:draft.appendixImages.map(({id,page,xMm,yMm,widthMm})=>({id,page,xMm,yMm,widthMm}))},"*");frame.current?.contentWindow?.postMessage({source:"sarabun-overlay-tool",...overlayToolRef.current},"*")}},[ready,frameKey]);
  useEffect(()=>{setOverlayMode(null)},[view,saved?.id,draft.type]);
  useEffect(()=>{if(overlayToolRef.current.id&&!draft.floatingItems.some(item=>item.id===overlayToolRef.current.id)&&!draft.appendixImages.some(item=>item.id===overlayToolRef.current.id))setOverlayMode(null)},[draft.floatingItems,draft.appendixImages]);
  useEffect(()=>{if(!overlayTool.placing)return;const cancel=(event:KeyboardEvent)=>{if(event.key==="Escape")setOverlayMode(null)};window.addEventListener("keydown",cancel);return()=>window.removeEventListener("keydown",cancel)},[overlayTool.placing]);

  useEffect(()=>{if(view!=="editor"||!html||ready)return;const timer=setTimeout(()=>{if(previewRetries.current<2){previewRetries.current++;setPreviewError(false);setFrameKey(key=>key+1)}else setPreviewError(true)},previewError?1000:15000);return()=>clearTimeout(timer)},[view,html,ready,frameKey,previewError]);
  useEffect(()=>{if(!toast)return;const timer=setTimeout(()=>setToast(null),3000);return()=>clearTimeout(timer)},[toast]);
  useEffect(()=>{const prevent=(e:BeforeUnloadEvent)=>{if(casesDirty||casesBusy||procurementDirty||procurementBusy||planPacksDirty||planPacksBusy||spendingPlansDirty||spendingPlansBusy||homeLayoutDirty||homeLayoutBusy||workdeskDirty||workdeskBusy||dictionaryDirty||dictionaryBusy||inventoryDirty||inventoryBusy||dirty||budgetDirty||registerDirty||registerBusy||directoryDirty||directoryBusy){e.preventDefault();e.returnValue=""}};window.addEventListener("beforeunload",prevent);return()=>window.removeEventListener("beforeunload",prevent)},[casesDirty,casesBusy,procurementDirty,procurementBusy,planPacksDirty,planPacksBusy,spendingPlansDirty,spendingPlansBusy,homeLayoutDirty,homeLayoutBusy,workdeskDirty,workdeskBusy,dictionaryDirty,dictionaryBusy,inventoryDirty,inventoryBusy,dirty,budgetDirty,registerDirty,registerBusy,directoryDirty,directoryBusy]);
  useEffect(()=>{if(googleResult)setToast({text:googleResult==="connected"?"เชื่อมต่อ Google Drive เรียบร้อยแล้ว":googleResult==="setup"?"กรุณาตั้งค่า Google OAuth และ SESSION_SECRET ตามคู่มือ": "เชื่อมต่อไม่สำเร็จ กรุณาลองใหม่และตรวจ Redirect URI",error:googleResult!=="connected"})},[googleResult]);
  function refreshPreview(){setReady(false);setPreviewError(false);setOverflow(false);previewRetries.current=0;setPreviewDraft({...draft});void loadAppendixSources(draft)}
  function busyNavigation(){if(casesBusy){setToast({text:"กำลังบันทึกแฟ้มงานสารบรรณ กรุณารอสักครู่"});return true;}if(casesDirty&&!confirm("มีแฟ้มงานสารบรรณที่ยังไม่บันทึก ต้องการละทิ้งการแก้ไขหรือไม่?"))return true;if(procurementBusy){setToast({text:"กำลังบันทึกงานจัดซื้อจัดจ้าง กรุณารอสักครู่"});return true;}if(procurementDirty&&!confirm("มีงานจัดซื้อจัดจ้างที่ยังไม่บันทึก ต้องการละทิ้งการแก้ไขหรือไม่?"))return true;if(planPacksBusy){setToast({text:"กำลังบันทึกงานแผนพัฒนาท้องถิ่น กรุณารอสักครู่"});return true;}if(planPacksDirty&&!confirm("มีงานแผนพัฒนาท้องถิ่นที่ยังไม่บันทึก ต้องการละทิ้งการแก้ไขหรือไม่?"))return true;if(spendingPlansBusy){setToast({text:"กำลังบันทึกแผนการใช้จ่ายเงินรวม กรุณารอสักครู่"});return true;}if(spendingPlansDirty&&!confirm("มีแผนการใช้จ่ายเงินรวมที่ยังไม่บันทึก ต้องการละทิ้งการแก้ไขหรือไม่?"))return true;if(homeLayoutBusy){setToast({text:"กำลังบันทึกหน้าหลัก กรุณารอสักครู่"});return true;}if(homeLayoutDirty&&!confirm("มีการปรับหน้าหลักที่ยังไม่บันทึก ต้องการละทิ้งการแก้ไขหรือไม่?"))return true;if(workdeskBusy){setToast({text:"กำลังบันทึกงาน กรุณารอสักครู่"});return true;}if(workdeskDirty&&!confirm("มีงานที่ยังไม่บันทึก ต้องการออกจากหน้านี้หรือไม่?"))return true;if(dictionaryBusy)return true;if(dictionaryDirty&&!confirm("มีคำที่ยังไม่บันทึก ต้องการละทิ้งการแก้ไขหรือไม่?"))return true;if(inventoryBusy){setToast({text:"กำลังบันทึกพัสดุ กรุณารอสักครู่"});return true;}if(inventoryDirty&&!confirm("มีรายการพัสดุที่ยังไม่บันทึก ต้องการออกจากหน้านี้หรือไม่?"))return true;if(!busyRef.current&&!registerBusy&&!directoryBusy){return directoryDirty&&!confirm("มีรายชื่อหน่วยงานที่ยังไม่บันทึก ต้องการละทิ้งการแก้ไขหรือไม่?");}setToast({text:"กำลังบันทึกหรือประมวลผลเอกสาร กรุณารอให้เสร็จก่อนเปลี่ยนหน้า"});return true}
  function navigate(next:View,back=false){if(next===view){setMobileNav(false);return true;}if(busyNavigation())return false;if(view==="register"&&registerDirty&&!confirm("มีทะเบียนที่ยังไม่บันทึก ต้องการออกจากหน้านี้หรือไม่?"))return false;if(view==="budget"&&budgetDirty&&!confirm("มีคำขอโอนงบที่ยังไม่บันทึก ต้องการออกจากหน้านี้หรือไม่?"))return false;if(view==="editor"&&dirty&&!confirm("มีการแก้ไขที่ยังไม่ได้บันทึก ต้องการออกจากหน้านี้หรือไม่?"))return false;if(!back){setProcurementReturn(null);setCircularReturn(null);setPlanPackReturn(null);setSpendingPlanReturn(null);setCaseFolderReturn(null);}triggerViewTransition(next);if(back)goBack();else setView(next);setMobileNav(false);setHistory(null);return true}
  function openProcurementCase(source:{caseId:string;docId?:string}){if(!navigate("procurement"))return;setCircularReturn(null);setProcurementReturn({caseId:source.caseId,docId:source.docId});}
  function openCircularCase(source:{caseId:string;docId?:string}){if(!navigate("procurement"))return;setProcurementReturn(null);setCircularReturn({caseId:source.caseId,docId:source.docId});}
  function openPlanPack(source:{packId:string;docRole?:'memo'|'form'}){if(!navigate("plan-packs"))return;setPlanPackReturn({packId:source.packId,docRole:source.docRole});}
  function openSpendingPlan(source:{planId:string;docKey?:string}){if(!navigate("spending-plans"))return;setSpendingPlanReturn({planId:source.planId,docKey:source.docKey});}
  function openCaseFolderItem(source:{caseId:string;itemId?:string}){if(!navigate("cases"))return;setCaseFolderReturn({folderId:source.caseId,itemId:source.itemId});}
  function update<K extends keyof Draft>(key:K,value:Draft[K]){setDraft(d=>({...d,[key]:value,...(["body","bodyMode","background","legalBasis","facts","consideration","proposal"].includes(key)?{contentBlocks:[]}:{}),...(key!=="status"?{status:"draft" as const}:{})}))}
  async function loadAppendixSources(value:Draft){const revision=++imageLoadRevision.current;setAppendixSources({});const ids=[...new Set([...value.appendixImages.map(image=>image.id),...value.floatingItems.filter(item=>item.kind==="image").map(item=>item.image.id)])];if(!ids.length)return;try{const sources=await getAppendixImageSources(ids);if(revision===imageLoadRevision.current)setAppendixSources(sources)}catch(error){if(revision!==imageLoadRevision.current)return;setAppendixSources({});setToast({text:error instanceof Error?error.message:"โหลดภาพแนบท้ายไม่สำเร็จ",error:true})}}
  function openDraft(d:SavedDraft){if(busyNavigation())return false;applyDraft(d);return true;}
  function applyDraft(d:SavedDraft){if(view==="editor"&&dirty&&!confirm("ละทิ้งการแก้ไขที่ยังไม่ได้บันทึกหรือไม่?"))return;setRecoveryKey(n=>n+1);const value=documentSchema.parse(d);setDraft(value);setPreviewDraft(value);void loadAppendixSources(value);setSaved(d);setBaseline(JSON.stringify(value));setSample(false);setHistory(null);setView("editor");setMobileNav(false);setReady(false)}
  function create(type:DocumentType){if(busyNavigation())return;if(view==="register"&&registerDirty&&!confirm("มีทะเบียนที่ยังไม่บันทึก ต้องการออกจากหน้านี้หรือไม่?"))return;if(view==="editor"&&dirty&&!confirm("ละทิ้งการแก้ไขที่ยังไม่ได้บันทึกหรือไม่?"))return;setRecoveryKey(n=>n+1);const base=type==="blank"?{...newDraft(type),subject:"เอกสารเปล่าใหม่",organization:"",department:"",address:"",phone:""}:type==="tor"?{...newDraft(type),subject:"พัสดุสำหรับงานจัดจ้าง/จัดซื้อ ... โดยวิธีเฉพาะเจาะจง",organization:organization.name,department:organization.department,address:organization.address,phone:organization.phone}:{...newDraft(type),organization:organization.name,department:organization.department,address:organization.address,phone:organization.phone};const value=type==="minutes"?{...base,...minutesPresetPatch(base,"committee-pack","replace"),startTime:"09:00",endTime:"12:00"}:base;setDraft(value);setPreviewDraft(value);setMinutesPart("all");imageLoadRevision.current++;setAppendixSources({});setSaved(null);setBaseline(JSON.stringify(value));setSample(false);setView("editor");setReady(false);setHistory(null)}
  async function persist(){if(isBackgroundSyncRunning()){setToast({text:"กำลังซิงก์โฟลเดอร์อยู่ กรุณารอซิงก์เสร็จก่อนบันทึกครับ",error:true});return null}if(attachmentBusy)throw new Error("กรุณารออัปโหลดไฟล์แนบให้เสร็จ");const submitted=JSON.stringify(draft);const result=await saveDocument(draft,saved?.id,saved?.version);if(!result.ok){setToast({text:result.error,error:true});return null}const canonical=documentSchema.parse(result.data);notifyCoreDraftSaved(result.data.id,result.data.version);setSaved(result.data);setBaseline(JSON.stringify(canonical));setDraft(current=>JSON.stringify(current)===submitted?canonical:current);setDocuments(await getDocuments());return result.data}
  const [saving,setSaving]=useState(false);
  async function save(){if(saving||pending||attachmentBusy)return;if(isBackgroundSyncRunning()){setToast({text:"กำลังซิงก์โฟลเดอร์อยู่ กรุณารอซิงก์เสร็จก่อนบันทึกครับ",error:true});return}setSaving(true);try{const result=await persist();if(result)setToast({text:result.localFileWarning||"บันทึกร่างเรียบร้อยแล้ว",error:!!result.localFileWarning})}catch{setToast({text:"ติดต่อเซิร์ฟเวอร์ไม่ได้ กรุณาลองบันทึกใหม่",error:true})}finally{setSaving(false)}}
  saveRef.current=save;
  async function loadSample(){if((saved||dirty)&&!(await appConfirm({title:'แทนข้อมูลในแบบฟอร์มด้วยตัวอย่าง?',description:'ระบบจะเติมข้อความตัวอย่างลงในช่องเนื้อหาของแบบฟอร์มปัจจุบัน',warnings:['ข้อความที่พิมพ์ไว้เดิมในฟอร์มจะถูกแทนที่','เลขทะเบียนและไฟล์แนบเดิมจะยังคงอยู่'],variant:'warning',confirmLabel:'ใส่ข้อมูลตัวอย่าง',cancelLabel:'ยกเลิก'})))return;setDraft(documentSample);setSample(true)}
  const [exporting,setExporting]=useState<'pdf'|'word'|null>(null);
  async function exportDocument(format:'pdf'|'word'){
    setExporting(format);
    try {
      const result=dirty||!saved?await persist():saved;if(!result)return;
      const activePart=draft.type==="minutes"&&draft.minutesPack.enabled?minutesPart:"all";
      const partQuery=activePart!=="all"?`?minutesPart=${activePart}`:"";
      const partSuffix=activePart==="attendance"?"-ใบเซ็นชื่อ":activePart==="agenda"?"-ระเบียบวาระ":activePart==="minutes"?"-รายงานการประชุม":"";
      const response=await fetch(`/api/documents/${result.id}/${format}${partQuery}`);
      if(!response.ok){const body=await response.json();throw new Error(body.error||"ส่งออกไม่สำเร็จ")}
      const blob=await response.blob(),url=URL.createObjectURL(blob),a=document.createElement("a");
      a.href=url;a.download=result.subject+partSuffix+(format==='word'?'.docx':'.pdf');a.click();setTimeout(()=>URL.revokeObjectURL(url),15000);
      setToast({text:response.headers.get('X-Sarabun-Storage-Warning')?'ดาวน์โหลดแล้ว แต่เก็บสำเนาในแฟ้มยังไม่สำเร็จ ตรวจที่ตั้งค่า → ที่เก็บและสำรองข้อมูล':format==='word'?"ดาวน์โหลด Word แล้ว · ตรวจการจัดหน้าหลังแก้ไขก่อนพิมพ์":"ดาวน์โหลด PDF เรียบร้อยแล้ว",error:!!response.headers.get('X-Sarabun-Storage-Warning')});
    } finally {setExporting(null)}
  }
  const exportPdf=()=>exportDocument('pdf'),exportWord=()=>exportDocument('word');
  function asyncJob(job:()=>Promise<void>){startTransition(async()=>{try{await job()}catch(e){setToast({text:e instanceof Error?e.message:"ดำเนินการไม่สำเร็จ",error:true})}})}
  const currentHeader=homeLayout.layout.headers[view as HeaderTarget];
  const anyBusy=saving||pending||attachmentBusy||!!exporting||casesBusy||procurementBusy||planPacksBusy||spendingPlansBusy||workdeskBusy||homeLayoutBusy||dictionaryBusy||inventoryBusy||registerBusy||directoryBusy;
  return <div data-home-canvas={view==="home"&&!!homeLayout.layout.canvasColor} data-workspace-fullscreen={fullscreen} data-header-custom={!!currentHeader&&currentHeader.background!=='default'} style={{...(currentHeader?headerAppearanceStyle(currentHeader):{}),...(view==="home"&&homeLayout.layout.canvasColor?homeCanvasStyle(homeLayout.layout.canvasColor):{})} as CSSProperties} data-workspace-view={view} data-workspace-category={workspaceCategories[view]} className={`app-shell ${sidebarCollapsed?"sidebar-collapsed":""}`}>
    <WorkspaceProgressBar active={anyBusy||!!viewSwitchingLabel} transitionKey={view}/>
    <ChalongLoadingOverlay visible={pending||attachmentBusy||!!viewSwitchingLabel} label={attachmentBusy?'กำลังอัปโหลดไฟล์แนบ…':viewSwitchingLabel||'กำลังประมวลผล…'}/>
    <BackgroundActivityPill visible={saving||!!exporting} label={exporting==='pdf'?'กำลังสร้างไฟล์ PDF…':exporting==='word'?'กำลังสร้างไฟล์ Word (.docx)…':'กำลังบันทึกร่าง…'}/>
    <a className="skip-link" href="#workspace-content">ข้ามไปยังเนื้อหา</a>
    {directoryOpen&&<dialog ref={directoryDialog} className="organization-directory-dialog" aria-label="จัดการรายชื่อหน่วยงาน" onCancel={e=>{e.preventDefault();closeDirectory();}}><div className="directory-dialog-close"><button type="button" disabled={directoryBusy} onClick={closeDirectory}><X size={16}/>ปิดรายชื่อหน่วยงาน</button></div><OrganizationDirectoryManager entries={directory} onChange={setDirectory} onDirty={setDirectoryDirty} onBusy={setDirectoryBusy}/></dialog>}
    <WorkspaceNavigation view={view} count={documents.length} connected={drive.connected} local={local} organization={organization.name} collapsed={sidebarCollapsed} mobileOpen={mobileNav} onToggle={toggleSidebar} onClose={closeMobileNav} onNavigate={navigate} onOpenCommandPalette={()=>setCommandOpen(true)} onLogout={()=>{if(!busyNavigation()){const hasDesktop=!!(window as unknown as {desktopApp?:{confirmExit?:()=>void}}).desktopApp?.confirmExit;setExitModalMode(hasDesktop?'quit':'logout');}}}/>
    <ExitQuoteModal open={!!exitModalMode} mode={exitModalMode||'logout'} busy={pending} onCancel={()=>{if(exitModalMode==='quit'){(window as unknown as {desktopApp?:{cancelExit?:()=>void}}).desktopApp?.cancelExit?.();}setExitModalMode(null);}} onConfirm={()=>{const mode=exitModalMode;setExitModalMode(null);if(mode==='quit'){(window as unknown as {desktopApp?:{confirmExit?:()=>void}}).desktopApp?.confirmExit?.();}else{asyncJob(async()=>{await logout()});}}}/>
    <WorkspaceCommandPalette open={commandOpen} documents={documents} onClose={()=>setCommandOpen(false)} onCreateDocument={create} onOpenDocument={openDraft} onNavigate={navigate} onOpenCaseFolder={folderId=>openCaseFolderItem({caseId:folderId})} onOpenProcurementCase={caseId=>openProcurementCase({caseId})}/>
    <SafeDeleteDialog open={!!deleteDocTarget} title="ยืนยันการลบเอกสาร" itemName={deleteDocTarget?.subject||"ร่างหนังสือ"} description="เอกสารจะถูกย้ายเข้าถังขยะ (สามารถกู้คืนภายหลังได้)" confirmLabel="ย้ายเข้าถังขยะ" busy={pending} onCancel={()=>setDeleteDocTarget(null)} onConfirm={()=>{const d=deleteDocTarget;if(!d)return;setDeleteDocTarget(null);asyncJob(async()=>{const result=await deleteDocument(d.id,d.version);if(!result.ok)throw new Error(result.error);setDocuments(await getDocuments());setToast({text:"ย้ายเข้าถังขยะแล้ว"})});}}/>
    <div className="main-shell" id="workspace-content" tabIndex={-1}>
    <header className="topbar workspace-control-deck"><div className="topbar-left"><button type="button" className={`topbar-stair-menu ${sidebarCollapsed?"is-collapsed":""}`} aria-label={sidebarCollapsed?"เปิดแถบเมนู":"พับแถบเมนู"} title="เปิด/ปิดแถบเมนู ([)" onClick={()=>{if(typeof window!=="undefined"&&window.innerWidth<=900)setMobileNav(true);else toggleSidebar();}}><span className="work-brand-compact" aria-hidden="true"><span className="wb-bar wb-bar-1"/><span className="wb-bar wb-bar-2"/><span className="wb-bar wb-bar-3"/></span></button>{view==="editor"?<div className="topbar-title-group"><button type="button" className="topbar-compact-btn" aria-label={draft.spendingPlanSource&&previousView==="spending-plans"?"กลับแผนการใช้จ่ายเงินรวม":draft.planPackSource&&previousView==="plan-packs"?"กลับงานแผนพัฒนาท้องถิ่น":(draft.procurementSource||draft.circularSource)&&previousView==="procurement"?"กลับงานจัดซื้อจัดจ้าง":draft.caseFolderSource&&previousView==="cases"?"กลับแฟ้มงานสารบรรณ":"กลับรายการ"} disabled={pending||attachmentBusy} onClick={()=>{if(draft.spendingPlanSource&&previousView==="spending-plans")openSpendingPlan(draft.spendingPlanSource);else if(draft.planPackSource&&previousView==="plan-packs")openPlanPack(draft.planPackSource);else if(draft.circularSource&&previousView==="procurement")openCircularCase(draft.circularSource);else if(draft.procurementSource&&previousView==="procurement")openProcurementCase(draft.procurementSource);else if(draft.caseFolderSource&&previousView==="cases")openCaseFolderItem(draft.caseFolderSource);else navigate("dashboard");}}><ArrowLeft size={14}/></button><h1 title={draft.subject.trim()||(saved?"แก้ไขร่างหนังสือ":"จัดทำร่างหนังสือใหม่")}>{draft.subject.trim()||(saved?"แก้ไขร่างหนังสือ":"จัดทำร่างหนังสือใหม่")}</h1><span className="topbar-breadcrumb-sub">{template(draft.type).name}</span><span className={`topbar-save-pill ${dirty?"is-dirty":saved?"is-saved":""}`}>{dirty?"ยังไม่บันทึก":saved?"บันทึกแล้ว":"ฉบับร่าง"}</span></div>:<div className="topbar-title-group"><strong>{{home:"หน้าหลัก",tasks:"งานของฉัน",projects:"โครงการประจำปี",cases:"แฟ้มงานสารบรรณ",procurement:"จัดซื้อจัดจ้าง","plan-packs":"งานแผนพัฒนาท้องถิ่น","spending-plans":"แผนการใช้จ่ายเงินรวม",inventory:"คลังพัสดุและครุภัณฑ์",register:"ทะเบียนรับ–ส่งหนังสือ",budget:"โอนงบประมาณ",reports:"รายงานระบบ",laws:"คลังกฎหมาย",calendar:"ปฏิทินงาน",bookings:"จองห้องประชุม",office:"งานธุรการ",dashboard:"เอกสารของฉัน",templates:"แบบหนังสือราชการ",editor:"จัดทำร่างหนังสือ",settings:"ตั้งค่าระบบ",guide:"คู่มือใช้งาน"}[view]}</strong></div>}</div><div className="topbar-right-actions">{view==="editor"&&<>{draft.procurementSource&&<button type="button" className="topbar-compact-btn" disabled={pending||attachmentBusy} onClick={()=>openProcurementCase(draft.procurementSource!)}><ArrowLeft size={13}/><span>เอกสาร {draft.procurementSource.docId}</span></button>}{draft.circularSource&&<button type="button" className="topbar-compact-btn" disabled={pending||attachmentBusy} onClick={()=>openCircularCase(draft.circularSource!)}><ArrowLeft size={13}/><span>กลับชุดหนังสือเวียน</span></button>}{draft.planPackSource&&<button type="button" className="topbar-compact-btn" disabled={pending||attachmentBusy} onClick={()=>openPlanPack(draft.planPackSource!)}><ArrowLeft size={13}/><span>กลับชุดงานแผนฯ</span></button>}{draft.spendingPlanSource&&<button type="button" className="topbar-compact-btn" disabled={pending||attachmentBusy} onClick={()=>openSpendingPlan(draft.spendingPlanSource!)}><ArrowLeft size={13}/><span>กลับแผนการใช้จ่ายเงินรวม</span></button>}<div className="pane-mode-group" role="group" aria-label="โหมดแบ่งหน้าจอ"><button type="button" className={`pane-mode-btn ${paneMode==="form"?"is-active":""}`} aria-pressed={paneMode==="form"} title="เน้นพิมพ์ฟอร์ม (Ctrl+\)" onClick={()=>setPaneMode("form")}><FileText size={13}/><span>เน้นพิมพ์ฟอร์ม</span></button><button type="button" className={`pane-mode-btn ${paneMode==="split"?"is-active":""}`} aria-pressed={paneMode==="split"} title="แบ่งครึ่งจอ (Ctrl+\)" onClick={()=>setPaneMode("split")}><Columns2 size={13}/><span>แบ่งครึ่งจอ</span></button><button type="button" className={`pane-mode-btn ${paneMode==="preview"?"is-active":""}`} aria-pressed={paneMode==="preview"} title="ดู A4 เต็มจอ (Ctrl+\)" onClick={()=>setPaneMode("preview")}><Eye size={13}/><span>ดู A4 เต็มจอ</span></button></div><button type="button" className="topbar-compact-btn" aria-label={exporting==='word'?'กำลังสร้าง Word…':'ดาวน์โหลด Word'} disabled={pending||overflow||missingOverlayPages.length>0||!ready||attachmentBusy} onClick={()=>asyncJob(exportWord)}><FileText size={14}/><span>{exporting==='word'?'กำลังสร้าง…':'Word'}</span></button><button type="button" className="topbar-compact-btn" aria-label="ดาวน์โหลด PDF" disabled={pending||overflow||missingOverlayPages.length>0||!ready||attachmentBusy} onClick={()=>asyncJob(exportPdf)}><ArrowDownToLine size={14}/><span>PDF</span></button><button type="button" className="topbar-compact-btn is-primary topbar-save-btn" aria-label="บันทึกร่าง" title="บันทึกร่าง (Ctrl+S)" disabled={saving||pending||attachmentBusy} onClick={save}>{saving||pending?<LoaderCircle className="spin" size={14}/>:<Save size={14}/>}<span>{saving?"กำลังบันทึก…":"บันทึก"}</span><kbd className="topbar-save-kbd">Ctrl+S</kbd></button></>}{view!=="editor"&&<button type="button" className="topbar-compact-btn" aria-label="เปิดค้นหาด่วน (Ctrl+K)" onClick={()=>setCommandOpen(true)}><Search size={14}/><span>ค้นหาด่วน</span><kbd style={{fontSize:10,opacity:0.7}}>⌘K</kbd></button>}<TaskAlertBell onOpenTask={task=>{if(view==="tasks"){if(busyNavigation())return false}else if(!navigate("tasks"))return false;setRequestedTask(task);return true}}/></div></header>
    {(view==="editor"||view==="dashboard")&&<RecoveryPanel scope="document" value={draft} enabled={view==="editor"&&dirty&&!attachmentBusy&&!pending} contextKey={(saved?.id||('new-'+draft.type))+'-'+recoveryKey} onRestore={value=>{if(busyNavigation())return;setRecoveryKey(n=>n+1);const recovered={...documentSchema.parse(value),status:"draft" as const};setDraft(recovered);void loadAppendixSources(recovered);setSaved(null);setBaseline('');setPreviewDraft(recovered);setView("editor");setSample(false);}}/>}
    {(view==="home"||view==="tasks"||view==="projects")&&<Workdesk requestedTask={requestedTask} onTaskOpened={()=>setRequestedTask(null)} fullscreen={fullscreen} onFullscreen={toggleFullscreen} mode={view} homeLayout={homeLayout.layout} initialItems={officeItems} documents={documents} onItemsChange={setOfficeItems} onNavigate={next=>{triggerViewTransition(next);setView(next);setMobileNav(false);setHistory(null)}} onOpenDocument={openDraft} onDirty={setWorkdeskDirty} onBusy={setWorkdeskBusy}/>}
    {view==="budget"&&<BudgetTransfers assets={assets} onDirtyChange={setBudgetDirty} onOpenDocument={d=>{setDocuments(list=>[d,...list.filter(x=>x.id!==d.id)]);openDraft(d);}}/>}
    {view==="reports"&&<ReportsDashboard/>}
    {view==="laws"&&<LawLibrary connected={drive.connected} onInsertCitation={citation=>{setDraft(d=>({...d,status:"draft",legalBasis:d.legalBasis.trim()?`${d.legalBasis.trim()}\n- ${citation}`:`- ${citation}`}));setView("editor");setToast({text:"แทรกคำอ้างอิงกฎหมายเข้าเอกสารร่างแล้ว"});}}/>}
    {view==="calendar"&&<WorkCalendar initial={initialCalendar} office={initialOffice} documents={documents} bookings={initialBookings.bookings} onOpenDocument={openDraft}/>}
    {view==="bookings"&&<MeetingBookings initial={initialBookings} documents={documents} onOpenDocument={openDraft}/>}
    {view==="register"&&<CorrespondenceRegister department={organization.department||organization.name} documents={documents} onOpenDocument={openDraft} onDirty={setRegisterDirty} onBusy={setRegisterBusy}/>}
    {view==="cases"&&<CaseFolderListPage requestedCase={caseFolderReturn} onRequestedCaseHandled={()=>setCaseFolderReturn(null)} onDirty={setCasesDirty} onBusy={setCasesBusy} onOpenDocument={casesBusy||casesDirty?()=>false:(d=>{if(d.caseFolderSource)setCaseFolderReturn({folderId:d.caseFolderSource.caseId,itemId:d.caseFolderSource.itemId});return openDraft(d);})} onDraftsChanged={rows=>setDocuments(list=>[...rows,...list.filter(item=>!rows.some(row=>row.id===item.id))])}/>}
    {view==="procurement"&&<ProcurementWorkspace department={organization.department} assets={assets} requestedCase={procurementReturn} onRequestedCaseHandled={()=>setProcurementReturn(null)} requestedCircularCase={circularReturn} onRequestedCircularHandled={()=>setCircularReturn(null)} onDirty={setProcurementDirty} onBusy={setProcurementBusy} onOpenDocument={procurementBusy||procurementDirty?()=>false:(d=>{if(d.circularSource)setCircularReturn({caseId:d.circularSource.caseId,docId:d.circularSource.docId});else if(d.procurementSource)setProcurementReturn({caseId:d.procurementSource.caseId,docId:d.procurementSource.docId});return openDraft(d);})} onDraftsChanged={rows=>setDocuments(list=>[...rows,...list.filter(item=>!rows.some(row=>row.id===item.id))])}/>}
    {view==="plan-packs"&&<PlanPacksWorkspace organization={organization.name} department={organization.department} phone={organization.phone} requestedPack={planPackReturn} onRequestedPackHandled={()=>setPlanPackReturn(null)} onDirty={setPlanPacksDirty} onBusy={setPlanPacksBusy} onOpenDocument={planPacksBusy||planPacksDirty?()=>false:(d=>{if(d.planPackSource)setPlanPackReturn({packId:d.planPackSource.packId,docRole:d.planPackSource.docRole});return openDraft(d);})} onOpenCaseFolder={folderId=>openCaseFolderItem({caseId:folderId})} onDraftsChanged={rows=>setDocuments(list=>[...rows,...list.filter(item=>!rows.some(row=>row.id===item.id))])}/>}
    {view==="spending-plans"&&<SpendingPlansWorkspace organization={organization.name} department={organization.department} phone={organization.phone} requestedPlan={spendingPlanReturn} onRequestedPlanHandled={()=>setSpendingPlanReturn(null)} onDirty={setSpendingPlansDirty} onBusy={setSpendingPlansBusy} onOpenDocument={spendingPlansBusy||spendingPlansDirty?()=>false:(d=>{if(d.spendingPlanSource)setSpendingPlanReturn({planId:d.spendingPlanSource.planId,docKey:d.spendingPlanSource.docKey});return openDraft(d);})} onDraftsChanged={rows=>setDocuments(list=>[...rows,...list.filter(item=>!rows.some(row=>row.id===item.id))])}/>}
    {view==="inventory"&&<InventoryWorkspace organization={organization.name} department={organization.department} connected={drive.connected} onDirty={setInventoryDirty} onBusy={setInventoryBusy} onOpenDocument={openDraft} onDraftsChanged={rows=>setDocuments(list=>[...rows,...list.filter(item=>!rows.some(row=>row.id===item.id))])}/>}
    {view==="office"&&<OfficeWorkspace initialItems={officeItems} documents={documents} onOpenDocument={openDraft}/>}
    {view==="dashboard"&&<DocumentDashboard
      documents={documents}
      assets={assets}
      pending={pending}
      onOpen={openDraft}
      onCreate={create}
      onOpenTemplates={()=>navigate("templates")}
      onImport={()=>{if(!busyNavigation())setWordImportOpen(true)}}
      onRefresh={()=>asyncJob(async()=>{setDocuments(await getDocuments());setToast({text:"อัปเดตรายการแล้ว"})})}
      onDuplicate={d=>asyncJob(async()=>{const copy=await duplicateDocument(d.id);setDocuments(await getDocuments());applyDraft(copy);setToast({text:"สร้างสำเนาร่างแล้ว"})})}
      onDelete={d=>setDeleteDocTarget(d)}
    />}
    {wordImportOpen&&<WordImportDialog onClose={()=>setWordImportOpen(false)} onImported={d=>{setWordImportOpen(false);setDocuments(list=>[d,...list.filter(x=>x.id!==d.id)]);applyDraft(d);setToast({text:d.localFileWarning||"นำเข้า Word แล้ว เปิดตรวจตัวอย่างและแก้ไขร่างได้",error:!!d.localFileWarning});}}/>}
    {view==="templates"&&<TemplateGallery onCreate={create} onImport={()=>{if(!busyNavigation())setWordImportOpen(true)}}/>}
    {view==="editor"&&<main className={`editor-main ${focusWriting?"editor-focus":""}`}>
      <EditorLayout paneMode={paneMode}><DocumentFormFlow><div className="form-intro" style={{marginBottom:10}}><div><h2 style={{fontSize:15,margin:0}}>{template(draft.type).name}</h2></div><button className="text-button" style={{fontSize:12.5}} onClick={loadSample} disabled={pending||attachmentBusy}><Sparkles size={13}/>ใช้ข้อมูลตัวอย่าง</button></div>{sample&&<div className="sample-notice">ข้อมูลสาธิต กรุณาเปลี่ยนเป็นข้อมูลจริงก่อนนำไปใช้งาน</div>}
      <DocumentFormNav progressKey={draft} issueCount={issues.length} external={draft.type==="external"}/><fieldset disabled={pending||attachmentBusy} className="editor-fields">
      <DocumentForm memoAnchorMm={memoAnchorMm} directory={directory} onManageOrganizations={()=>setDirectoryOpen(true)} onPlaceSignature={placeSignature} key={saved?.id||draft.type} draft={draft} savedId={saved?.id} allDocuments={documents} onOpenCaseFolder={openCaseFolderItem} onOpenSiblingDraft={openDraft} onCaseFolderLoaded={setActiveCaseFolder} organization={organization} sources={appendixSources} onSources={setAppendixSources} pages={pages} onBusy={setAttachmentBusy} onChange={patch=>setDraft(d=>({...d,...patch,...(Object.keys(patch).some(key=>["body","bodyMode","background","facts","legalBasis","consideration","proposal","sectionHeadings","minutesMode","meetingAgenda","minutesIntroduction"].includes(key))?{contentBlocks:[]}:{}),status:"draft"}))}/><div id="form-review" className="review-card"><div className="section-title"><h3><ShieldCheck size={19}/>ตรวจทานก่อนส่งออก</h3><span className={`badge ${issues.length?"draft":"success"}`}>{issues.length?`${issues.length} จุดที่ต้องเติม`:"ข้อมูลหลักครบ"}</span></div>{issues.length?<details className="review-issues"><summary>ดูข้อมูลที่ยังต้องเติม {issues.length} จุด</summary><ul>{issues.map(issue=><li key={issue}>{issue}</li>)}</ul></details>:<p className="review-pass"><CheckCircle2 size={16}/>กรอกข้อมูลหลักครบแล้ว โปรดตรวจเนื้อหาและอำนาจผู้ลงนาม</p>}{draft.type==="other"&&<p className="error-text">หนังสืออื่นไม่มีแบบตายตัว ต้องปรับให้ตรงกับหลักฐานเฉพาะงาน</p>}{draft.confidentiality!=="ปกติ"&&<p className="error-text">รุ่นนี้ไม่รองรับการอัปโหลดหนังสือลับขึ้น Drive</p>}<label className="check-label"><input type="checkbox" checked={draft.status==="reviewed"} disabled={issues.length>0} onChange={e=>update("status",e.target.checked?"reviewed":"draft")}/><span>ฉันได้ตรวจเนื้อหา รูปแบบ ผู้รับ และอำนาจผู้ลงนามแล้ว</span></label><p className="field-note">รายการนี้ช่วยตรวจข้อมูลเบื้องต้น ไม่ใช่การรับรองความถูกต้องตามระเบียบทุกกรณี</p><CoreAiProofreadPanel draft={draft} onApplyPatch={patch=>setDraft(d=>({...d,...patch,...(Object.keys(patch).some(key=>["body","bodyMode","background","facts","legalBasis","consideration","proposal","sectionHeadings","minutesMode","meetingAgenda","minutesIntroduction"].includes(key))?{contentBlocks:[]}:{}),status:"draft"}))}/></div>
      <details className="storage-card"><summary className="section-title"><h3><Cloud size={19}/>จัดเก็บ Google Drive</h3><span className={`badge ${drive.connected?"success":"neutral"}`}>{drive.connected?"เชื่อมต่อแล้ว":"รอเชื่อมต่อ"}</span></summary><label>จัดกลุ่มปีตาม<select value={draft.yearMode} onChange={e=>update("yearMode",e.target.value as Draft["yearMode"])}><option value="fiscal">ปีงบประมาณ (1 ต.ค. – 30 ก.ย.)</option><option value="calendar">ปีปฏิทิน (1 ม.ค. – 31 ธ.ค.)</option></select></label><div className="folder-path"><FolderOpen size={15}/>สารบรรณ / {template(draft.type).name} / {draft.date?`${draft.yearMode==="fiscal"?"ปีงบประมาณ":"ปีปฏิทิน"} ${documentYear(draft.date,draft.yearMode)}`:"ยังไม่ระบุปี"}</div>{unnumberedEligible&&<label className="check-label"><input type="checkbox" checked={allowUnnumberedDraft} onChange={e=>setAllowUnnumberedDraft(e.target.checked)}/><span>ฉันตรวจเนื้อหาแล้ว ขอจัดเก็บฉบับร่างที่ยังไม่มีเลขทะเบียน (ยังไม่ใช่ฉบับออกหนังสือ)</span></label>}<button className="secondary full-width" disabled={attachmentBusy||pending||!drive.connected||(draft.status!=="reviewed"&&!(allowUnnumberedDraft&&unnumberedEligible))||overflow||missingOverlayPages.length>0||!ready||draft.confidentiality!=="ปกติ"} onClick={()=>asyncJob(async()=>{const current=dirty||!saved?await persist():saved;if(!current)return;const result=await uploadDocument(current.id,current.version,allowUnnumberedDraft&&unnumberedEligible);if(!result.ok)throw new Error(result.error);const list=await getDocuments();setDocuments(list);setSaved(list.find(d=>d.id===current.id)||current);setToast({text:"จัดเก็บ PDF บน Google Drive แล้ว"})})}><Cloud size={17}/>{allowUnnumberedDraft&&unnumberedEligible?"จัดเก็บฉบับร่างรอเลขทะเบียนบน Drive":"บันทึก PDF ไปยัง Drive"}</button>{saved?.driveFileId&&<a className="text-link" target="_blank" rel="noreferrer" href={`https://drive.google.com/file/d/${saved.driveFileId}/view`}>เปิดไฟล์บน Drive{saved.syncedVersion!==saved.version?" (มีการแก้ไขใหม่ที่ยังไม่ได้ซิงก์)":""}<ArrowRight size={14}/></a>}</details></fieldset>{saved&&<DocumentSourcePanel key={saved.id} documentId={saved.id}/>} {saved&&<button className="history-button" onClick={()=>asyncJob(async()=>setHistory(await getHistory(saved.id)))}><History size={16}/>ดูประวัติการดำเนินการ</button>}{history&&<div className="history-panel"><h3>ประวัติร่างหนังสือ</h3>{history.map((h,i)=><p key={i}><span>{{create:"สร้างร่าง",word_import:"นำเข้าจาก Word",update:"แก้ไขร่าง",drive_upload:"อัปโหลด Drive",delete:"ลบร่าง"}[h.action]||h.action} · ฉบับ {h.version}</span><small>{new Date(h.at).toLocaleString("th-TH")}</small></p>)}</div>}
      </DocumentFormFlow><div className="preview-pane" aria-hidden={focusWriting} inert={focusWriting}><LegalReader/><div className="preview-toolbar"><div><span className="live-dot"/><strong>ตัวอย่างหนังสือ</strong></div><div><select aria-label="ขนาดตัวอย่าง" value={zoom} onChange={e=>setZoom(Number(e.target.value))}>{[50,65,75,100].map(n=><option key={n} value={n}>{n}%</option>)}</select><button type="button" aria-label="โหลดตัวอย่างใหม่" title="โหลดตัวอย่างใหม่โดยไม่ลบข้อความ" onClick={refreshPreview}><RefreshCw size={18}/></button><button aria-label="พิมพ์เอกสาร" title="พิมพ์เอกสาร" disabled={!ready||overflow||missingOverlayPages.length>0||pending||attachmentBusy} onClick={()=>{if(dirty&&!confirm("พิมพ์ตัวอย่างที่ยังไม่ได้บันทึกหรือไม่?"))return;if(draft.attachmentFiles.length){asyncJob(exportPdf);return;}frame.current?.contentWindow?.postMessage("sarabun-print","*")}}><Printer size={18}/></button></div></div>
      {overlayTool.placing&&<div className="signature-placement" role="status"><span>คลิกจุดกึ่งกลางที่ต้องการวางภาพ / ลายเซ็นบนกระดาษ</span><button type="button" onClick={()=>setOverlayMode(null)}>ยกเลิกการวาง</button></div>}
      <div className="preview-info"><span>{draft.type==="plan"||draft.layout==="asset-register-landscape"?"A4 แนวนอน · 297 × 210 มม.":"A4 · 210 × 297 มม."}</span><span>{draft.type==="plan"||draft.layout==="asset-register-landscape"?"TH SarabunIT๙ · 13–16 pt":"TH SarabunIT๙ · 16 pt"}</span></div>
      {draft.type==="minutes"&&draft.minutesPack.enabled&&<div className="minutes-part-switcher" role="tablist" aria-label="เลือกดูและส่งออกทีละฉบับ">
        <button type="button" role="tab" aria-selected={minutesPart==="all"} className={minutesPart==="all"?"is-active":""} onClick={()=>setMinutesPart("all")}>รวมชุด</button>
        {draft.minutesPack.includeAttendance&&<button type="button" role="tab" aria-selected={minutesPart==="attendance"} className={minutesPart==="attendance"?"is-active":""} onClick={()=>setMinutesPart("attendance")}>1. ใบเซ็นชื่อ</button>}
        {draft.minutesPack.includeAgenda&&<button type="button" role="tab" aria-selected={minutesPart==="agenda"} className={minutesPart==="agenda"?"is-active":""} onClick={()=>setMinutesPart("agenda")}>2. ระเบียบวาระ</button>}
        {draft.minutesPack.includeMinutes&&<button type="button" role="tab" aria-selected={minutesPart==="minutes"} className={minutesPart==="minutes"?"is-active":""} onClick={()=>setMinutesPart("minutes")}>3. รายงานการประชุม</button>}
      </div>}{previewError&&<div className="overflow-alert" role="alert">ตัวอย่างเอกสารยังโหลดไม่สำเร็จ กดโหลดตัวอย่างใหม่เพื่อสร้างอีกครั้ง</div>}{overflow&&<div className="overflow-alert" role="alert">ส่วนหัวหรือองค์ประกอบยาวเกินหน้า กรุณาลดหรือแบ่งข้อความก่อนส่งออก</div>}{missingOverlayPages.length>0&&<div className="overflow-alert missing-overlay-alert" role="alert">มีข้อความหรือภาพวางอิสระอยู่บนหน้าที่ไม่มีแล้ว (หน้า {toArabicDigits(missingOverlayPages.join(", "))})</div>}<div className="paper-scroll" inert={pending||attachmentBusy}><div className="paper-scale" style={{width:(draft.type==="plan"||draft.layout==="asset-register-landscape"?1123:794)*zoom/100,height:previewHeight*zoom/100}}><iframe key={frameKey} ref={frame} title="ตัวอย่างหนังสือ A4" sandbox="allow-scripts allow-modals" srcDoc={html} style={{width:draft.type==="plan"||draft.layout==="asset-register-landscape"?1123:794,height:previewHeight,transform:`scale(${zoom/100})`}}/></div><AttachmentPreview files={draft.attachmentFiles}/></div>
      <div className="a4-desk-controls" role="toolbar" aria-label="ควบคุมการแสดงผลกระดาษ A4" data-testid="a4-desk-controls">
        <button type="button" className={zoom===65?"is-active":""} onClick={()=>setZoom(65)}>พอดีความกว้าง</button>
        <button type="button" className={zoom===85?"is-active":""} onClick={()=>setZoom(85)}>85%</button>
        <button type="button" className={zoom===100?"is-active":""} onClick={()=>setZoom(100)}>100%</button>
        <span className="a4-desk-sep" aria-hidden="true"/>
        <span className="a4-desk-page">{ready?`หน้า 1 / ${toArabicDigits(pages)}`:"กำลังจัดหน้า…"}</span>
        <span className="a4-desk-sep" aria-hidden="true"/>
        <button type="button" aria-label="โหลดตัวอย่างใหม่" title="โหลดตัวอย่างใหม่" onClick={refreshPreview}><RefreshCw size={13}/></button>
        <button type="button" aria-label="พิมพ์เอกสาร" title="พิมพ์เอกสาร" disabled={!ready||overflow||missingOverlayPages.length>0||pending||attachmentBusy} onClick={()=>{if(dirty&&!confirm("พิมพ์ตัวอย่างที่ยังไม่ได้บันทึกหรือไม่?"))return;if(draft.attachmentFiles.length){asyncJob(exportPdf);return;}frame.current?.contentWindow?.postMessage("sarabun-print","*")}}><Printer size={13}/></button>
      </div>
      <div className="preview-footer"><ShieldCheck size={14}/><span>{ready?`ตัวอย่าง ${toArabicDigits(pages)} หน้า`:"กำลังจัดหน้า…"}</span></div></div></EditorLayout>
    </main>}
    {view==="settings"&&<main className="page-main settings-main workspace-page">
      <WorkspaceHeading icon={Settings2} title="ตั้งค่าระบบ"/>
      <SettingsSections id="workspace-settings" label="หมวดการตั้งค่า" sections={[
        {id:'organization',label:'ข้อมูลหน่วยงาน',description:'ค่าเริ่มต้นสำหรับเอกสารใหม่',content:<section className="panel settings-card"><div className="section-title"><h2><Settings2 size={20}/>ข้อมูลหน่วยงานหลัก</h2></div><div className="field-grid">{([['name','ชื่อส่วนราชการ'],['department','หน่วยงานเจ้าของเรื่อง'],['address','ที่อยู่'],['phone','โทรศัพท์'],['prefix','รหัสหน่วยงานสำหรับอ้างอิงเลขที่']] as const).map(([key,label])=><label className={key==="address"||key==="name"?"wide":""} key={key}>{label}<input value={organization[key]} onChange={e=>setOrganization(o=>({...o,[key]:e.target.value}))}/></label>)}</div><button className="primary" disabled={pending||!organization.name.trim()} onClick={()=>asyncJob(async()=>{await saveOrganization(organization);setToast({text:"บันทึกข้อมูลหน่วยงานแล้ว"})})}><Save size={16}/>บันทึกข้อมูลหน่วยงาน</button></section>},
        {id:'directory',label:'รายการกรอกอัตโนมัติ',description:'รายชื่อหน่วยงานที่ใช้บ่อย',dirty:directoryDirty,busy:directoryBusy,content:<section className="panel settings-card organization-directory-card"><OrganizationDirectoryManager entries={directory} onChange={setDirectory} onDirty={setDirectoryDirty} onBusy={setDirectoryBusy}/></section>},
        {id:'drive',label:'Google Drive',description:'บัญชีและการเชื่อมต่อ',content:<section className="panel settings-card"><div className="section-title"><h2><Cloud size={20}/>Google Drive</h2><span className={`badge ${drive.connected?"success":"neutral"}`}>{drive.connected?"เชื่อมต่อแล้ว":"ยังไม่ได้เชื่อมต่อ"}</span></div><p>{drive.connected?drive.email:"เชื่อมต่อบัญชีหน่วยงานเพื่อจัดเก็บและสำรองไฟล์ PDF"}</p>{drive.configured?<a className="primary" href="/api/google/connect"><Cloud size={16}/>{drive.connected?"เชื่อมต่อบัญชีอีกครั้ง":"เชื่อมต่อ Google Drive"}<ArrowRight size={16}/></a>:<div className="setup-note"><strong>ยังไม่ได้ตั้งค่า Google OAuth</strong><p>กำหนดค่า <code>GOOGLE_CLIENT_ID</code> และ <code>GOOGLE_CLIENT_SECRET</code> ในไฟล์ <code>.env.local</code></p></div>}</section>},
        {id:'storage',label:'ที่เก็บและสำรองข้อมูล',description:'โฟลเดอร์ฐานข้อมูลและกู้คืน',content:<StorageSettings/>},
      ]}/>
    </main>}
    {view==="guide"&&<WorkspaceGuide/>}
    </div>{toast&&<div role={toast.error?"alert":"status"} className={`toast ${toast.error?"toast-error":""}`}>{toast.error?<X size={19}/>:<CheckCircle2 size={19}/>}<span>{toast.text}</span><button aria-label="ปิดข้อความ" onClick={()=>setToast(null)}><X size={15}/></button></div>}
  </div>;
}
