import {chromium} from 'playwright'
for(const executablePath of [undefined,process.env.CHROMIUM||'/usr/bin/chromium']){
  const b=await chromium.launch({executablePath})
  try {
    const page=await b.newPage()
    const cdp=await b.newBrowserCDPSession()
    const {arguments:args}=await cdp.send('Browser.getBrowserCommandLine')
    const flags=args.filter(a=>a.startsWith('--')&&!a.startsWith('--user-data-dir='))
    console.log(JSON.stringify({
      version:b.version(),flags,
      entries:await page.evaluate(()=>PerformanceObserver.supportedEntryTypes)
    }))
  } finally {await b.close()}
}
