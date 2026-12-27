import { useState } from 'devkit:react';
import { appIcon as demoIcon } from 'devkit:branding';
import { AppWindow, FileImage, Images, X } from 'devkit:icons';
import { TextInput } from 'devkit:TextControl';
import SegmentedControl from 'devkit:SegmentedControl';
import type { FileDesk } from '../../../tool-ui/tool-types';
import {
  icoSizes,
  touchSize,
  manifestSizes,
  faviconSizes,
  iconManifest,
  iconLinks,
  iconFilename,
  type IconDetails,
  type IconSize,
} from '../sizes';
import { CopyInfo, definition, Execute, Guide, Messages, SaveImage, Source, useRaster } from './ImageBase';
import { bytes } from './image-view';

const tool = definition('favicon-kit');
const groups = [
  { name: '浏览器', symbol: AppWindow, sizes: icoSizes, files: ['favicon.ico', ...icoSizes.map(iconFilename)] },
  { name: '主屏幕', symbol: FileImage, sizes: [touchSize], files: [iconFilename(touchSize)] },
  {
    name: 'PWA',
    symbol: Images,
    sizes: manifestSizes,
    files: ['site.webmanifest', ...manifestSizes.map(iconFilename)],
  },
];

function Icon({
  size,
  src,
  details,
  scale = size,
}: {
  size: IconSize;
  src?: string;
  details?: IconDetails;
  scale?: number;
}) {
  // Once exported, show the exact encoded PNG instead of scaling the master again.
  const png = useRaster(details?.icons[size]);
  const url = png?.url || src;
  return url ? <img width={scale} height={scale} src={url} alt="" /> : <FileImage size={scale} aria-hidden />;
}

function IconExamples({
  src,
  name,
  details,
  demo,
}: {
  src?: string;
  name: string;
  details?: IconDetails;
  demo: boolean;
}) {
  const [theme, changeTheme] = useState('light');
  const [scale, changeScale] = useState('180');
  const common = { src, details };
  return (
    <section className="im-card im-examples" aria-label="图标尺寸预览">
      <header className="im-row">
        <h2>原尺寸检查</h2>
        {demo && <small>示例母图</small>}
        <div className="im-end">
          <SegmentedControl
            label="预览背景"
            value={theme}
            options={[
              { value: 'light', label: '浅色' },
              { value: 'dark', label: '深色' },
            ]}
            onChange={changeTheme}
          />
        </div>
      </header>
      <div className="im-app-example" data-appearance={theme}>
        <div className="im-sizes">
          {icoSizes.map((size) => (
            <figure key={size}>
              <Icon {...common} size={size} />
              <figcaption>{size} px</figcaption>
            </figure>
          ))}
        </div>
        <section className="im-browser">
          <h3>浏览器标签</h3>
          <div className="im-tab">
            <Icon {...common} size={16} />
            <strong title={name}>{name}</strong>
            <X size={14} aria-hidden />
          </div>
        </section>
        <section className="im-home">
          <header className="im-row">
            <h3>主屏幕</h3>
            <div className="im-end">
              <SegmentedControl
                label="主屏幕预览尺寸"
                value={scale}
                options={[
                  { value: '60', label: '60 px' },
                  { value: '180', label: '180 px' },
                ]}
                onChange={changeScale}
              />
            </div>
          </header>
          <figure>
            <Icon {...common} size={touchSize} scale={Number(scale)} />
            <figcaption title={name}>{name}</figcaption>
          </figure>
        </section>
      </div>
    </section>
  );
}

function IconFiles({ name, packed }: { name: string; packed?: string }) {
  const [variant, choose] = useState('basic');
  const expanded = variant === 'more';
  const snippet = expanded ? iconLinks(true) : (packed ?? iconLinks());
  return (
    <section className="im-card im-package">
      <header className="im-row">
        <h2>打包内容</h2>
        <small className="im-end">{faviconSizes.length} 个 PNG · 1 个 ICO</small>
      </header>
      <ul>
        {groups.map(({ name, symbol: Glyph, sizes, files }) => (
          <li key={name}>
            <strong>
              <Glyph size={18} aria-hidden />
              {name}
            </strong>
            <span>{sizes.join('、')} px</span>
            <code>{files.join(' · ')}</code>
          </li>
        ))}
      </ul>
      <header className="im-row">
        <h3>{expanded ? '扩展引用' : 'links.html'}</h3>
        <SegmentedControl
          label="引用范围"
          value={variant}
          onChange={choose}
          options={[
            { value: 'basic', label: '基础引用' },
            { value: 'more', label: '完整引用' },
          ]}
        />
        <div className="im-end">
          <CopyInfo label="复制引用代码" content={snippet} />
        </div>
      </header>
      <pre tabIndex={0} aria-label="HTML 引用代码">
        {snippet}
      </pre>
      {expanded && (
        <>
          <header className="im-row">
            <h3>site.webmanifest</h3>
            <small className="im-end">应用名称与 PWA 图标</small>
          </header>
          <pre tabIndex={0} aria-label="站点清单">
            {iconManifest(name)}
          </pre>
        </>
      )}
    </section>
  );
}

export function IconPackage(desk: FileDesk<IconDetails>) {
  const { images, options, file } = desk;
  const master = useRaster(file);
  const packed = images?.files[0];
  const name = options.name || (file ? '应用' : 'DevKit');
  return (
    <div className="im-desk im-icons">
      <header className="im-row im-card im-sourcebar">
        <Source label="图标母图" asset={master} desk={desk} />
        <label className="im-row im-name">
          <span>应用名称</span>
          <TextInput
            type="text"
            placeholder={name}
            value={options.name ?? ''}
            onChange={(e) => desk.option('name', e.target.value)}
            disabled={desk.busy}
          />
        </label>
        <div className="im-row im-pack">
          <Execute desk={desk} tool={tool} disabled={!!master?.error} />
          {packed && (
            <span className="im-zip">
              <strong className="im-filename">{packed.name}</strong>
              <small>{bytes(packed.blob.size)}</small>
            </span>
          )}
          <SaveImage desk={desk}>下载图标 ZIP</SaveImage>
        </div>
        <Guide desk={desk} tool={tool}>
          <p>更换母图或改名后重新生成 ZIP。基础引用与包内的 links.html 一致，完整引用还列出浏览器各尺寸的路径。</p>
        </Guide>
      </header>
      <Messages desk={desk} error={master?.error} />
      <div className="im-icons-grid">
        <IconExamples src={file ? master?.url : demoIcon} name={name} details={images?.details} demo={!file} />
        <IconFiles name={name} packed={images?.text} />
      </div>
    </div>
  );
}
