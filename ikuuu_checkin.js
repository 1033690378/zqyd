/*
 * iKuuu VPN 每日签到 - 青龙面板脚本
 * 
 * 使用说明：
 * 1. 在青龙面板添加环境变量 IKUUU_COOKIE
 * 2. Cookie 获取方式：
 *    - 浏览器登录 https://ikuuu.win
 *    - F12 → Application → Cookies → 复制所有 cookie
 *    - 格式: "key1=value1; key2=value2"
 * 
 * cron: 0 9 * * * （每天早上9点）
 * 
 * 依赖：无需额外依赖，使用 Node.js 内置 https 模块
 */

const https = require('https');
const http = require('http');
const url = require('url');

// ========== 青龙环境变量 ==========
const COOKIE = process.env.IKUUU_COOKIE || '';
const BASE = 'https://ikuuu.win';

// ========== 通知函数（青龙兼容） ==========
function notify(title, content) {
    try {
        if (typeof $ === 'object' && $.sendMsg) {
            $.sendMsg(`${title}\n${content}`);
        }
    } catch (e) {}
    console.log(`\n📢 ${title}`);
    console.log(content);
}

// ========== HTTP 请求封装 ==========
function request(method, path, opts = {}) {
    return new Promise((resolve, reject) => {
        const u = new URL(BASE + path);
        const isHttps = u.protocol === 'https:';
        const mod = isHttps ? https : http;
        
        const headers = {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0',
            'Accept': 'application/json, text/plain, */*',
            'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
            ...opts.headers
        };
        
        if (COOKIE) {
            headers['Cookie'] = COOKIE;
        }
        
        const req = mod.request({
            hostname: u.hostname,
            port: u.port || (isHttps ? 443 : 80),
            path: u.pathname + u.search,
            method,
            headers,
            timeout: 15000,
            rejectUnauthorized: false
        }, (res) => {
            let body = '';
            res.on('data', chunk => body += chunk);
            res.on('end', () => {
                // 处理重定向
                if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
                    console.log(`  ↪ 重定向: ${res.statusCode} → ${res.headers.location}`);
                    resolve({ status: res.statusCode, body: '', headers: res.headers });
                    return;
                }
                
                let data = body;
                try { data = JSON.parse(body); } catch (e) {}
                resolve({ status: res.statusCode, body: data, headers: res.headers, raw: body });
            });
        });
        
        req.on('error', (e) => reject(e));
        req.on('timeout', () => { req.destroy(); reject(new Error('请求超时')); });
        
        if (opts.body) {
            req.write(typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body));
        }
        req.end();
    });
}

// ========== 主流程 ==========
async function main() {
    console.log('='.repeat(50));
    console.log('🦞 iKuuu VPN 每日签到');
    console.log('='.repeat(50));
    console.log(`时间: ${new Date().toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })}`);
    
    if (!COOKIE) {
        console.log('❌ 未配置 IKUUU_COOKIE 环境变量！');
        console.log('请在青龙面板环境变量中添加: IKUUU_COOKIE=你的Cookie');
        return;
    }
    
    console.log(`Cookie: ${COOKIE.substring(0, 30)}...`);
    
    // 1. 先访问首页验证 Cookie 有效性
    console.log('\n📡 验证登录状态...');
    try {
        const checkResp = await request('GET', '/user');
        if (checkResp.status === 302 || checkResp.status === 301) {
            const location = checkResp.headers.location || '';
            if (location.includes('login')) {
                console.log('❌ Cookie 已过期，需要重新获取！');
                notify('iKuuu 签到失败', 'Cookie 已过期，请重新登录获取');
                return;
            }
        }
        console.log(`  状态: ${checkResp.status}`);
    } catch (e) {
        console.log(`  ⚠ 验证出错: ${e.message}，继续尝试签到...`);
    }
    
    // 2. 执行签到
    console.log('\n🎯 执行签到...');
    try {
        const resp = await request('POST', '/user/checkin', {
            headers: {
                'Content-Type': 'application/json',
                'X-Requested-With': 'XMLHttpRequest'
            }
        });
        
        console.log(`  HTTP: ${resp.status}`);
        console.log(`  响应: ${JSON.stringify(resp.body)}`);
        
        // 分析结果
        if (resp.body && resp.body.ret !== undefined) {
            // V2Board 风格响应
            if (resp.body.ret === 1) {
                console.log('✅ 签到成功！');
                notify('iKuuu 签到成功', resp.body.msg || '已成功领取每日流量');
            } else {
                console.log(`⚠ ${resp.body.msg || '未知结果'}`);
                if (resp.body.msg && resp.body.msg.includes('已经')) {
                    console.log('ℹ 今日已签到，无需重复');
                    notify('iKuuu 签到', '今日已签到过');
                } else {
                    notify('iKuuu 签到异常', resp.body.msg || JSON.stringify(resp.body));
                }
            }
        } else if (resp.status === 200) {
            console.log('✅ 签到请求成功');
            notify('iKuuu 签到', `响应: ${JSON.stringify(resp.body)}`);
        } else if (resp.status === 302) {
            console.log('❌ Cookie 无效，需要重新登录');
            notify('iKuuu 签到失败', 'Cookie 已失效，请重新获取');
        } else {
            console.log(`⚠ 未知状态: ${resp.status}`);
            notify('iKuuu 签到异常', `HTTP ${resp.status}: ${JSON.stringify(resp.body)}`);
        }
    } catch (e) {
        console.log(`❌ 签到请求失败: ${e.message}`);
        notify('iKuuu 签到失败', `请求异常: ${e.message}`);
    }
    
    console.log('\n' + '='.repeat(50));
}

main().catch(e => {
    console.error('脚本异常:', e);
    notify('iKuuu 签到脚本异常', e.message);
});
