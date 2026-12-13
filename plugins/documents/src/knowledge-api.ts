import { createContext, useContext } from 'react';
import { opsRequest } from 'devkit:v1/operations';

export const templates = ['部署手册', '故障排查', '项目交接'] as const;
export type Template = (typeof templates)[number];
export type Article = { title: string; project: string; folder: string; tags: string[]; body: string };
export type KnowledgePage = Article & { id: string; revision: number; updated: string; actor: string };
const knowledgeRequest = <T>(action: string, value?: unknown) => opsRequest<T>('knowledge', action, value);
const developmentDocsRequest = <T>(action: string, value?: unknown) => opsRequest<T>('dev-docs', action, value);
const libraries = {
  knowledge: { section: 'knowledge', name: '团队知识库', request: knowledgeRequest },
  'dev-docs': { section: 'dev-docs', name: '开发文档管理', request: developmentDocsRequest },
} as const;
export type DocumentSection = keyof typeof libraries;
export const DocumentSectionContext = createContext<DocumentSection>('knowledge');
export const useDocumentLibrary = () => libraries[useContext(DocumentSectionContext)];
