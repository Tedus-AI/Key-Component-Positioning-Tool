# Key-Component-Positioning-Tool（關鍵元件定位）

讀取機構的 PCB 2D 圖面（目前 DXF；PDF、DWG 規劃中），對位後點出重要元件的位置，換算成 5G RRU 的「元件相對高度」與 3D「橫向位置」。

- 線上版：https://tedus-ai.github.io/Key-Component-Positioning-Tool/
- 規劃書：[docs/PLAN.md](docs/PLAN.md)
- **正式版已經做進 5G RRU**（「📐 機構圖定位」分頁，程式碼在 5G RRU repo 的 `kcp/`）：套用位置、存檔、圖面存 SharePoint 都在那邊。
- 這裡的線上版是當初的**雛形**：只讀檔，不連資料庫、不寫回 5G RRU；留著當測試用。
