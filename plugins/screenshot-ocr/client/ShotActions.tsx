import { useState } from 'devkit:react';
import { Copy, Download } from 'devkit:icons';
import { saveBlob } from 'devkit:files';
import { screenshotName, screenshotPng } from '../image';

export function ShotActions({ file, region, onNotice }) {
  const [working, setWorking] = useState(false);
  const [receipt, setReceipt] = useState('');
  const subject = region ? '选区' : '原图';
  async function output(save) {
    setWorking(true);
    setReceipt('');
    try {
      const png = await screenshotPng(file, region);
      if (save) {
        const message = await saveBlob(png, screenshotName());
        setReceipt(message);
        onNotice(message, 'info');
      } else {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
        onNotice('已复制' + subject + '图片', 'success');
      }
    } catch {
      setReceipt(
        save ? '另存' + subject + '失败，请检查选区或更换保存位置。' : '无法复制' + subject + '，请另存 PNG。',
      );
      onNotice(
        save ? '无法保存图片，请检查选区或更换保存位置。' : '复制图片失败，请检查选区或另存 PNG。',
        'error',
      );
    } finally {
      setWorking(false);
    }
  }
  return (
    <div className="ocr-foot ocr-shot-actions">
      <button type="button" className="ocr-link" disabled={working} onClick={() => output(false)}>
        <Copy size={15} />
        复制{subject}
      </button>
      <button
        type="button"
        className="ocr-link"
        disabled={working}
        onClick={() => output(true)}
        title={'选择保存位置，将' + subject + '按原始分辨率另存为 PNG'}
      >
        <Download size={15} />
        另存{subject} PNG
      </button>
      {receipt && <span role="status">{receipt}</span>}
    </div>
  );
}
