// A local shop with no storage or network. Only this module injects faults.
export function cart(variant, sizes = ['S', 'L']) {
  const row = size => {
    const target = size === 'L'
    const skip = target && variant === 'skip' ? 'tabindex="-1"' : ''
    const shield = target && variant === 'glass' ? '<i id="shield"></i>' : ''
    const button = target && variant === 'missing' ? '' :
      `<button ${skip} aria-label="Remove tee ${size}">Remove</button>`
    return `<li data-line="tee-${size}"><span>Everyday tee · ${size}</span>
      <div>${button}${shield}</div></li>`
  }
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>Basket</title>
    <style>
      *{box-sizing:border-box}
      body{margin:32px 20px;background:#f3f2ee;color:#192f35;font:18px "Liberation Sans",sans-serif}
      main{background:white;border-radius:16px;padding:20px}
      h1{display:flex;justify-content:space-between;align-items:center;margin:0;font-size:26px}
      output{background:${variant === 'tint' ? '#743953' : '#18594c'};color:white;
        border-radius:20px;font-size:18px;line-height:32px;text-align:center;width:32px}
      ul{padding:0;margin:20px 0}
      li{border-top:1px solid #ddd;display:flex;align-items:center;justify-content:space-between;padding:18px 0}
      div{position:relative}
      i{position:absolute;inset:0}
      button{appearance:none;font:inherit;font-size:16px;border:1px solid #24505c;
        color:#24505c;border-radius:8px;padding:11px 14px;background:white}
      :focus-visible{outline:3px solid #9a4200;outline-offset:3px}
      a{color:#24505c;font-size:16px}
    </style>
    <main><h1>Your basket <output>${sizes.length}</output></h1>
    <ul>${sizes.map(row).join('')}</ul>
    <a href="#help">Sizing guide</a></main>
    <script>
      document.querySelector('ul').addEventListener('click', event => {
        const button = event.target.closest('button')
        if (!button || ${variant === 'inert'}) return
        const item = ${variant === 'wrong'} ? document.querySelector('li') : button.closest('li')
        item.remove()
        document.querySelector('output').textContent = document.querySelectorAll('li').length
      })
    </script></html>`
}
