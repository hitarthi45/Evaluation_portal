import puppeteer from 'puppeteer-core';
import path from 'path';
import fs from 'fs';

const EDGE_PATH = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const ARTIFACT_DIR = 'C:\\Users\\Dhyana\\.gemini\\antigravity\\brain\\9fc512fb-b6f2-4f7d-9353-9dfae71c2282';

async function verifyModule1() {
  console.log('--- Launching Edge Browser for Module 1 UI Verification ---');
  const browser = await puppeteer.launch({
    executablePath: EDGE_PATH,
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1280,800'],
  });

  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 800 });

  try {
    // 1. Visit Login
    console.log('Navigating to http://localhost:5173/login');
    await page.goto('http://localhost:5173/login', { waitUntil: 'networkidle2' });
    await page.screenshot({ path: path.join(ARTIFACT_DIR, 'm1-login-screen.png') });
    console.log('Saved m1-login-screen.png');

    // 2. Click Faculty Demo Pill
    console.log('Clicking Faculty demo credentials pill');
    await page.evaluate(() => {
      const buttons = Array.from(document.querySelectorAll('button'));
      const facultyBtn = buttons.find(b => b.textContent?.includes('Faculty'));
      if (facultyBtn) facultyBtn.click();
    });

    // 3. Click Submit
    console.log('Submitting login form');
    await page.click('button[type="submit"]');
    await page.waitForNavigation({ waitUntil: 'networkidle2' });

    console.log('Current URL:', page.url());
    await page.screenshot({ path: path.join(ARTIFACT_DIR, 'm1-faculty-dashboard.png') });
    console.log('Saved m1-faculty-dashboard.png');

    // 4. Logout
    console.log('Logging out');
    await page.click('button[title="Sign out"]');
    await page.waitForNavigation({ waitUntil: 'networkidle2' });

    // 5. Admin Login
    console.log('Logging in as Admin');
    await page.evaluate(() => {
      const buttons = Array.from(document.querySelectorAll('button'));
      const adminBtn = buttons.find(b => b.textContent?.includes('Admin'));
      if (adminBtn) adminBtn.click();
    });
    await page.click('button[type="submit"]');
    await page.waitForNavigation({ waitUntil: 'networkidle2' });

    // 6. Navigate to Users & Roles
    console.log('Navigating to /admin/users');
    await page.goto('http://localhost:5173/admin/users', { waitUntil: 'networkidle2' });
    await page.screenshot({ path: path.join(ARTIFACT_DIR, 'm1-admin-users.png') });
    console.log('Saved m1-admin-users.png');

    console.log('--- Module 1 UI Verification PASSED Successfully ---');
  } catch (error) {
    console.error('Verification failed:', error);
    process.exit(1);
  } finally {
    await browser.close();
  }
}

verifyModule1();
