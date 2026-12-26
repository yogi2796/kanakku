// Makes the report file and opens the share sheet (save to Files or Drive, WhatsApp, email...).
import * as Print from 'expo-print';
import { File, Paths } from 'expo-file-system';
import { ReportDoc, ReportView, reportCsv, reportFileBase, reportHtml } from './reportExport';
import { shareFile, shareJson } from './safety';

const A4 = { width: 595, height: 842 }; // points at 72 per inch

export async function shareReportPdf(view: ReportView, doc: ReportDoc, accent: string): Promise<boolean> {
  const { uri } = await Print.printToFileAsync({ html: reportHtml(doc, accent), ...A4 });
  // The printer picks a random file name; give it a readable one before sharing.
  const named = new File(Paths.cache, `${reportFileBase(view, doc)}.pdf`);
  if (named.exists) named.delete();
  await new File(uri).move(named);
  return shareFile(named.uri, 'application/pdf', 'Save or send the report');
}

export async function shareReportCsv(view: ReportView, doc: ReportDoc): Promise<boolean> {
  return shareJson(`${reportFileBase(view, doc)}.csv`, reportCsv(doc), 'text/csv', 'Save or send the report');
}
