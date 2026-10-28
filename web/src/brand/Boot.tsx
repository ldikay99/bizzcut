import { BrandMark } from './Brand';

/** Full-screen loading state with the brand mark. */
export function Boot({ text }: { text: string }) {
  return (
    <div className="boot" role="status">
      <div className="boot-inner">
        <span className="boot-mark">
          <BrandMark size={44} />
        </span>
        <span className="muted">{text}</span>
      </div>
    </div>
  );
}
