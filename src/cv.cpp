#include <cstring>
#include <opencv2/imgproc.hpp>
#include <opencv2/videoio.hpp>

// The caller owns the mapped texture. Never retain it past this call.
extern "C" int project(const unsigned char* data, int w, int h, int stride,
                       int channels, const unsigned char* ranges, int count,
                       int vertical, unsigned char* out) noexcept {
    try {
        cv::Mat pixels(h,w,CV_8UC(channels),const_cast<unsigned char*>(data),stride);
        cv::Mat hsv, mask, part, line;
        cv::cvtColor(pixels,hsv,cv::COLOR_BGR2HSV);
        for(int i=0;i<count;++i){
            const auto* p=ranges+6*i;
            cv::inRange(hsv,cv::Scalar(p[0],p[1],p[2]),cv::Scalar(p[3],p[4],p[5]),part);
            if(i==0) part.copyTo(mask);
            else cv::bitwise_or(mask,part,mask);
        }
        cv::reduce(mask,line,vertical,cv::REDUCE_AVG,CV_8U);
        std::memcpy(out,line.data,line.total());
        return 1;
    } catch(...) { return 0; }
}

// Only used for explicitly selected DirectShow inputs, never as fallback.
extern "C" int camera(int index,int width,int height,int fps,
                      unsigned char** ptr,int* w,int* h,int* stride) noexcept {
    static cv::VideoCapture cap;
    static cv::Mat frame;
    try {
        if(!cap.isOpened()){
            if(!cap.open(index,cv::CAP_DSHOW)) return 0;
            cap.set(cv::CAP_PROP_FRAME_WIDTH,width);
            cap.set(cv::CAP_PROP_FRAME_HEIGHT,height);
            cap.set(cv::CAP_PROP_FPS,fps);
        }
        if(!cap.read(frame)||frame.type()!=CV_8UC3) {cap.release();return 0;}
        *ptr=frame.data; *w=frame.cols; *h=frame.rows; *stride=int(frame.step[0]);
        return 1;
    } catch(...) {cap.release(); return 0;}
}

#include <opencv2/imgcodecs.hpp>
// Called only for an outstanding editor request. Rust copies the encoded
// bytes before the next call on this same thread.
extern "C" size_t snapshot(const unsigned char* data, int w, int h, int stride,
                           int channels, const unsigned char** out) noexcept {
    static thread_local std::vector<unsigned char> jpeg;
    try {
        cv::Mat pixels(h,w,CV_8UC(channels),const_cast<unsigned char*>(data),stride);
        cv::Mat scaled;
        if (w>2560 || h>1600) {
            double ratio=std::min(2560.0/w,1600.0/h);
            cv::resize(pixels,scaled,{},ratio,ratio,cv::INTER_AREA);
        } else scaled=pixels;
        if (!cv::imencode(".jpg",scaled,jpeg,{cv::IMWRITE_JPEG_QUALITY,89})) return 0;
        *out=jpeg.data();
        return jpeg.size();
    } catch(...) {return 0;}
}
#include "ocr.hpp"
