import { Optimizer } from './Optimizer';
import * as reports from './reports';
export const tools = { 'svg-optimize': { directory: { section: 'images', position: 50, purpose: '优化 SVG 源文并预览' }, Document: Optimizer, Report: reports.Comparison } };
