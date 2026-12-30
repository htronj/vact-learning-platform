const header =
  'ma_cau,phan,chuyen_de,do_kho,noi_dung,phuong_an_a,phuong_an_b,phuong_an_c,phuong_an_d,dap_an,loi_giai,nhom';

export const INVALID_QUESTION_IMPORT_CSV = [
  header,
  'OK-1,math,Đại số,easy,"Tính $1 + 1$.",1,2,3,4,B,"Vì 1+1=2",',
  'ERR-1,sai_mon,Đại số,easy,"Câu lỗi môn học",1,2,,,A,,',
  'OK-2,en,Grammar,medium,"She ___ here.",is,are,am,be,A,,',
  'ERR-2,sci,Vật lý,hard,"Câu lỗi đáp án",Nhanh,Chậm,,,D,,',
].join('\r\n');

export const VALID_QUESTION_IMPORT_CSV = [
  header,
  'OK-1,math,Đại số,easy,"Tính $1 + 1$.",1,2,3,4,B,"Vì 1+1=2",',
  'ERR-1,math,Đại số,easy,"Câu lỗi môn học",1,2,,,A,,',
  'OK-2,en,Grammar,medium,"She ___ here.",is,are,am,be,A,,',
  'ERR-2,sci,Vật lý,hard,"Câu lỗi đáp án",Nhanh,Chậm,,,B,,',
].join('\r\n');

export const DUPLICATE_QUESTION_IMPORT_CSV = [
  header,
  'Q-1,math,Đại số,easy,Tính $1 + 1$.,1,2,,,B,,',
  'Q-2,math,Đại số,easy,"  tính   $1 + 1$.  ",1,2,,,B,,',
  'Q-3,math,Đại số,easy,Tính $1 + 2$.,2,3,,,B,,',
].join('\r\n');
