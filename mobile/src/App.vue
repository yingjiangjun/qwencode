<script>
export default {
  onLaunch() {},
  onShow() {},
  onHide() {}
}
</script>

<style>
page {
  background: #f4f6fa;
  color: #1f2430;
  font-size: 28rpx;
  font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB",
    "Microsoft YaHei", "Segoe UI", sans-serif;
}

view, uni-view, text, uni-text, input, uni-input, button, uni-button {
  box-sizing: border-box;
}

button {
  margin: 0;
  padding: 0;
  font-size: 28rpx;
  line-height: normal;
  background: transparent;
}

button::after {
  border: none;
}

.page {
  min-height: 100vh;
  padding: 24rpx;
  padding-bottom: 48rpx;
}

.card {
  background: #fff;
  border-radius: 24rpx;
  padding: 24rpx;
  margin-bottom: 24rpx;
  box-shadow: 0 2rpx 8rpx rgba(20, 30, 60, 0.06);
}

.section-title {
  font-size: 28rpx;
  font-weight: 600;
  margin-bottom: 20rpx;
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.muted {
  color: #6b7280;
  font-size: 24rpx;
}

.empty {
  text-align: center;
  color: #6b7280;
  padding: 48rpx 0;
  font-size: 26rpx;
}

.field {
  margin-bottom: 24rpx;
}

.label {
  display: block;
  font-size: 24rpx;
  color: #6b7280;
  margin-bottom: 12rpx;
}

.input {
  width: 100%;
  height: 80rpx;
  padding: 0 24rpx;
  border: 1rpx solid #e5e8ef;
  border-radius: 16rpx;
  font-size: 28rpx;
  background: #fafbfc;
}

.input:focus {
  border-color: #3b5bfd;
  background: #fff;
}

.btn {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 80rpx;
  padding: 0 28rpx;
  border-radius: 16rpx;
  font-size: 28rpx;
  font-weight: 500;
}

.btn:active {
  opacity: 0.85;
}

.btn[disabled] {
  opacity: 0.55;
}

.btn-primary {
  background: #3b5bfd;
  color: #fff;
}

.btn-outline {
  background: #fff;
  color: #1f2430;
  border: 1rpx solid #e5e8ef;
}

.btn-danger {
  background: #fff;
  color: #e5484d;
  border: 1rpx solid #f3c1c3;
}

.btn-block {
  width: 100%;
}

.btn-sm {
  height: 56rpx;
  padding: 0 18rpx;
  font-size: 24rpx;
  border-radius: 12rpx;
}

.row-actions {
  display: flex;
  gap: 16rpx;
}

.row-actions .btn {
  flex: 1;
}

.badge {
  display: inline-block;
  padding: 4rpx 14rpx;
  border-radius: 999rpx;
  font-size: 22rpx;
  font-weight: 600;
}

.badge-in {
  background: #e5f6ee;
  color: #30a46c;
}

.badge-out {
  background: #fdebec;
  color: #e5484d;
}

.badge-warn {
  background: #fff4e0;
  color: #b47007;
}

.seg {
  display: flex;
  background: #eef0f4;
  border-radius: 18rpx;
  padding: 6rpx;
  margin-bottom: 24rpx;
}

.seg-item {
  flex: 1;
  text-align: center;
  padding: 18rpx 0;
  font-size: 28rpx;
  color: #6b7280;
  border-radius: 14rpx;
  font-weight: 500;
}

.seg-item.active-in {
  background: #fff;
  color: #30a46c;
  box-shadow: 0 2rpx 8rpx rgba(0, 0, 0, 0.08);
}

.seg-item.active-out {
  background: #fff;
  color: #e5484d;
  box-shadow: 0 2rpx 8rpx rgba(0, 0, 0, 0.08);
}

.list-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 18rpx 0;
  border-bottom: 1rpx solid #e5e8ef;
  font-size: 26rpx;
  gap: 16rpx;
}

.list-row:last-child {
  border-bottom: none;
}

.stat-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 20rpx;
  margin-bottom: 24rpx;
}

.stat-card {
  background: #fff;
  border-radius: 24rpx;
  padding: 24rpx;
  box-shadow: 0 2rpx 8rpx rgba(20, 30, 60, 0.06);
}

.stat-label {
  font-size: 24rpx;
  color: #6b7280;
  margin-bottom: 12rpx;
}

.stat-value {
  font-size: 44rpx;
  font-weight: 700;
}

.stat-card.in .stat-value {
  color: #30a46c;
}

.stat-card.out .stat-value {
  color: #e5484d;
}

.stock-result {
  margin-top: 24rpx;
  padding: 24rpx;
  border-radius: 18rpx;
  background: #f0f7ff;
  font-size: 26rpx;
  line-height: 1.8;
}

.stock-result.err {
  background: #fdebec;
}

.photo-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 20rpx;
}

.photo-card {
  position: relative;
  height: 260rpx;
  border-radius: 20rpx;
  overflow: hidden;
  background: #f0f2f7;
  border: 2rpx dashed #c9d0de;
}

.photo {
  width: 100%;
  height: 100%;
}

.photo-placeholder {
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12rpx;
  color: #6b7280;
  font-size: 24rpx;
}

.photo-icon {
  font-size: 56rpx;
}

.photo-label {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  padding: 12rpx;
  text-align: center;
  font-size: 22rpx;
  color: #fff;
  background: rgba(20, 25, 40, 0.55);
}

.photo-hint {
  margin-top: 16rpx;
  font-size: 22rpx;
  color: #6b7280;
  line-height: 1.6;
}

.mock-tip {
  margin-top: 16rpx;
  padding: 18rpx;
  border-radius: 14rpx;
  background: #fff4e0;
  color: #8a5a06;
  font-size: 24rpx;
  line-height: 1.6;
}

.recognize-tip {
  margin-top: 16rpx;
  padding: 18rpx;
  border-radius: 14rpx;
  background: #f0f7ff;
  color: #1f4f9c;
  font-size: 24rpx;
  line-height: 1.6;
}

.recognize-tip.err {
  background: #fdebec;
  color: #e5484d;
}

.candidate-list {
  margin-top: 8rpx;
}

.candidate {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
  padding: 20rpx;
  border: 1rpx solid #e5e8ef;
  border-radius: 16rpx;
  margin-bottom: 14rpx;
}

.candidate.selected {
  border-color: #3b5bfd;
  background: #f0f3ff;
}

.candidate-name {
  font-size: 28rpx;
  font-weight: 600;
  margin-bottom: 6rpx;
}

.candidate-stock {
  font-size: 24rpx;
  color: #3b5bfd;
  white-space: nowrap;
}

.selected-product {
  padding: 20rpx;
  border-radius: 16rpx;
  background: #f7f8fb;
  margin-bottom: 20rpx;
}

.selected-name {
  font-size: 30rpx;
  font-weight: 600;
  margin-bottom: 8rpx;
}
</style>
