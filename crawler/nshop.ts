// 네이버 검색 API 예제 - 블로그 검색
import dotenv from 'dotenv';
import request from 'request';
import TelegramBot from "node-telegram-bot-api";
const { NAVER_CLIENT_ID, NAVER_CLIENT_SECRET } = process.env; // ENV
const { TG_TOKEN_MABONGPAPA, TG_CHATID_MABONGPAPA } = process.env; // ENV
if (!NAVER_CLIENT_ID || !NAVER_CLIENT_SECRET) {
    dotenv.config();
};
const bot = new TelegramBot(TG_TOKEN_MABONGPAPA, { polling: false });
const items = ['lg w2320'];
items.forEach(item => {
    request.get({
        url: `https://openapi.naver.com/v1/search/shop.json?sort=asc&exclude=used:rental:cbshop&query=${encodeURI(item)}`,
        headers: { 'X-Naver-Client-Id': process.env.NAVER_CLIENT_ID, 'X-Naver-Client-Secret': process.env.NAVER_CLIENT_SECRET }
    }, function (error, response, body) {
        let message = "";
        if (!error && response.statusCode == 200) {
            const data = JSON.parse(body);
            // 렌탈/구독 키워드가 포함된 상품 제외 필터링 (API exclude 1차 필터링 후 2차 보완)
            const filteredItems = data.items.filter((item: any) => {
                const cleanTitle = item.title.replace(/<[^>]*>?/g, '');
                return !cleanTitle.includes('렌탈') && !cleanTitle.includes('구독');
            });

            console.log("필터링 후 상품 목록:", filteredItems);
            if (filteredItems.length === 0) {
                message = `[nShop] ${item} (렌탈 제외) 검색 결과가 없습니다.`;
            } else {
                const { title, lprice, link } = filteredItems[0];
                message = "[nShop]\n" + title.replace(/<[^>]*>?/g, '') + "\n" + Number(lprice).toLocaleString() + "원\n" + link;
            };
        } else {
            message = "[nShop] " + 'error = ' + response.statusCode;
        };
        // console.log(message);
        bot.sendMessage(TG_CHATID_MABONGPAPA, message);
    });
});