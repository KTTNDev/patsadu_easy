import type {ReactNode} from 'react';
import {ChevronDown,type LucideIcon} from 'lucide-react';

export function WorkspaceHeading({actions}:{icon?:LucideIcon;title?:string;description?:string;actions?:ReactNode}){
 if(!actions)return null;
 return <div className="workspace-action-strip">{actions}</div>;
}

export function DetailNote({title,children}:{title:string;children:ReactNode}){
 return <details className="workspace-detail"><summary><span>{title}</span><ChevronDown size={17} aria-hidden="true"/></summary><div>{children}</div></details>;
}

export function WorkspaceEmpty({icon:Icon,title,description,action}:{icon:LucideIcon;title:string;description:string;action?:ReactNode}){
 return <div className="workspace-empty"><span aria-hidden="true"><Icon size={32}/></span><h2>{title}</h2><p>{description}</p>{action}</div>;
}
