#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <fcntl.h>
#include <poll.h>
#include <errno.h>
#define CMD(a,b,c,d) ((uint32_t)(a)|((uint32_t)(b)<<8)|((uint32_t)(c)<<16)|((uint32_t)(d)<<24))
#define CNXN CMD('C','N','X','N')
#define OPEN CMD('O','P','E','N')
#define OKAY CMD('O','K','A','Y')
#define WRTE CMD('W','R','T','E')
#define CLSE CMD('C','L','S','E')
struct hdr{uint32_t cmd,a,b,len,sum,magic;};
int io(int fd,void *b,size_t n,int wr){size_t o=0;while(o<n){struct pollfd p={fd,wr?POLLOUT:POLLIN,0};if(poll(&p,1,5000)<=0)return -1;ssize_t r=wr?write(fd,(char*)b+o,n-o):read(fd,(char*)b+o,n-o);if(r<0&&(errno==EAGAIN||errno==EINTR))continue;if(r<=0)return -1;o+=r;}return 0;}
int sendpkt(int fd,uint32_t cmd,uint32_t a,uint32_t b,const char *d,size_t n){char buf[8192];struct hdr h={cmd,a,b,n,0,cmd^0xffffffff};if(n>sizeof(buf)-sizeof(h))return -1;for(size_t i=0;i<n;i++)h.sum+=(unsigned char)d[i];memcpy(buf,&h,sizeof(h));if(n)memcpy(buf+sizeof(h),d,n);return io(fd,buf,sizeof(h)+n,1);}
int main(int argc,char**argv){alarm(25);setbuf(stdout,NULL);int fd=open(getenv("ADB_DEVICE")?getenv("ADB_DEVICE"):"/dev/mhi_ADB",O_RDWR|O_NONBLOCK);if(fd<0){perror("open ADB");return 1;}if(sendpkt(fd,CNXN,0x01000000,4096,"host::",7))return 2;int opened=0;for(int count=0;count<256;count++){struct hdr h;char b[65537];if(io(fd,&h,sizeof(h),0)){puts("ADB receive timeout");return 3;}if(h.magic!=(h.cmd^0xffffffff)||h.len>65536){puts("ADB invalid header");return 4;}if(h.len&&io(fd,b,h.len,0))return 5;b[h.len]=0;if(h.cmd==CNXN){puts("ADB connected");const char svc[] = "shell:cat /sys/bus/iio/devices/iio:device0/in_voltage_pmx75_vph_pwr_input";if(sendpkt(fd,OPEN,1,0,svc,strlen(svc)+1))return 6;opened=1;}else if(h.cmd==WRTE){fwrite(b,1,h.len,stdout);if(sendpkt(fd,OKAY,1,h.a,NULL,0))return 7;}else if(h.cmd==CLSE){sendpkt(fd,CLSE,1,h.a,NULL,0);return 0;}else if(h.cmd!=OKAY){printf("ADB unexpected command %08x\n",h.cmd);return 8;}}return !opened;}
