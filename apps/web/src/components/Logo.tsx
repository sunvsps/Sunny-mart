export const CONDO_NAME = 'Life Sathorn Sierra Condo';

export function Logo() {
  return (
    <div className="logo">
      <img src="./icon-192.png" alt="" width={36} height={36} />
      <div>
        <div className="logo-name">
          Sunny<span>Mart</span>
        </div>
        <div className="logo-condo">{CONDO_NAME}</div>
      </div>
    </div>
  );
}
