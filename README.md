# Vua Tiếng Việt

Cho 2 chữ cái, người chơi lần lượt đưa ra từ 2 tiếng có trong từ điển, mỗi tiếng bắt đầu bằng một chữ.
Ví dụ `C – H`: cá heo, cơ hội. Không giới hạn thời gian; ai bí thì thua.

## Chạy

Nháy đúp `ChoiGame.bat`, hoặc chạy `python server.py` rồi mở http://localhost:8000. Cần Python 3, không cần cài thêm gì.

Cho máy khác cùng mạng Wi-Fi/LAN truy cập: nháy đúp `ChoiGame-LAN.bat` (hoặc `python server.py --lan`) rồi gửi họ
địa chỉ hiện trên màn hình. Mỗi trình duyệt là một ván riêng, chưa chơi chung ván qua mạng được.

## Luật

- Phải gõ đúng dấu. Các cách viết "hoà/hòa", "kỹ/kĩ" được coi là một.
- Đ và D khác nhau; A/Ă/Â, E/Ê, O/Ô/Ơ, U/Ư cũng vậy ("ăn" bắt đầu bằng Ă).
- Không dùng lại từ đã đánh. Nhập sai được nhập lại, không bị phạt.
- Từ điển không có tên riêng. Cụm "từ chỉ loại + danh từ một tiếng" (khúc vải, con hổ) cũng được nhận, dù không có trong từ điển.
  Máy chỉ xét khuôn chứ không hiểu nghĩa. Danh sách từ chỉ loại: `web/loai-tu.txt`.
- Từ khác mà máy không biết: game tìm câu ví dụ trên Wikipedia tiếng Việt (cần mạng; từ đó được gửi tới Wikipedia)
  để người chơi tham khảo, không tự chấp nhận. Muốn tính thì bấm "Vẫn tính từ này". Từ được lưu vào `web/tu-them.txt`; xoá dòng tương ứng nếu bấm nhầm.

## Kiểm thử

`node --test`

## Từ điển

Tổng hợp từ [undertheseanlp/dictionary](https://github.com/undertheseanlp/dictionary) (GPL-3.0) và
[duyet/vietnamese-wordlist](https://github.com/duyet/vietnamese-wordlist) (GPL-2.0).
Danh sách danh từ lấy từ [winstonleedev/tudien](https://github.com/winstonleedev/tudien), nguồn này không ghi rõ giấy phép.
Nếu phân phối lại game, hãy tuân theo các giấy phép này.
