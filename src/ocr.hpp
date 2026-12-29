#pragma once
#include <algorithm>
#include <cmath>
#include <string>
namespace {
using namespace cv;
// 14-row, four-bit intensity prototypes after correcting the HUD's italic slant.
// Dynamic programming permits touching digits without relying on clean gaps.
const char *const patterns[] = {
    "000017de610000028db40300002aea20400003ce800200016dd610000029eb41000003aeb41000004ce910000006ee500001018e"
    "b300000039da30000004ce920000016dd710000016aa510000", // /
    "38deffb6207dfdceeb407eec8cfd707efc4dfe808dfc6dff817dfc8bff926dec8afea37efd6bfea36efd2bffb38dfd69efb49dfd"
    "79efb45bfebbeea304deefeb50005aaba510", // 0
    "46aefff825aefdeee84cfc7beeb3dfd59fed5cee69eeb7bee78efb6ade98dfc5bee86dfe1bff76dfd7bfe87cfe7bfea7cfc59ffd"
    "adfc44ceeffe93039bbb82", // 0
    "548ceefb5256dfdddeb368fe97dee85affa4ceeb5befb6bed679dfa6bee588dfc7bfe888dfb6bffa48efa4bfea78dfc6aef977ce"
    "c79ee975cfeabee8818cfeeec56116abba51", // 0
    "239efff92049cdbdfe934bedbbeeb54bcba9dfb36cdb65efb349dd68dfc428dd66efc64ade85efd64ceea6efe52aee97bed529ee"
    "b9cfd627ccbbdd9404c9cfed7221368aba62", // 0
    "9bba99aa534bfebace7149fecacea349efcadec459efcbdfc55adecbdfc64adecbdfd62aedcadfe81afca8dff83bfc67cfe83afc"
    "77cfea37efdbcdd9239edba9860039a98532", // 0
    "aaa9acdc748cfc9cfe958bfd9aeea59bfe99efb49beea8cfb49cddb9adb58cecba9cc68cecaa9bd77cfb8acc858aec56dd7489dd"
    "77ceb776ac98dec8536a98cd953246779952", // 0
    "aa99abdc6bdeb9aec7bddba9cd7bedba8ae8bfdab9ad8aed88bc959dd85aea57be96bfd848c97cfd87ce95aeb68cfa59ec768db8"
    "9cc7459b8aa93336779740", // 0
    "6699999742aed87bfd61add97aed72aee97afe82aef97aee828ee97aee937dea7aeea36efb69efb36efd6bffc499ce9cffb4badf"
    "cdfea38adfedfd9347bedcba730246666543",                                                               // 0
    "037cc727bdfe86deffea99beffa503beea1039eea3039eea3019ffc3008fec1018efb2007efb4016ffc4006efd30059aa2", // 1
    "0037cc837bdfe86deffe939beffa003beea0039eea0039eea0019ffc0008fec0018efb0007deb0016eeb0006efd00059b9", // 1
    "015ada6adeecaefffc7adffd118eec006ced015cfd004cfe003cfd006dfd005ced004ded004dfe0049ba",               // 1
    "16789b5369dfd858adfe9598dfea467cff9437bef9416cfe9302afe92119ffa4128efa5237dfb4137eea2014fe80025985", // 1
    "57999436aeff8258dffb157cffe147cffd236beeb425aeeb5159eea6149ffc614befc6139efd7137cfc71259cb61236775", // 1
    "125789a3679cda358accb379adcb369bdca258bed9258bdd9247beea146bffc136aefd1359dfd1258bec0247aa90137986", // 1
    "125789a369dda9359dea8379dfb7369dfc8258dfd9258cfea247bfea146add8146bee91359efb1258cea0247ab80137885", // 1
    "0037ad6148bdeea77dffeea848befea6103aefa40029efb30029efc40018efc41119ffb30017ceb40017deb40017efb40005dfc3"
    "00148994",                                                                                           // 1
    "38acc6abcfd7cedec8bfefd759cfd616bdd803afd803aee803ccf904beea04beda14beea039de90368a6",               // 1
    "114666549cefdb6beefc948defc7037dfc6149dfb5138cfc5027bfd6027bfe6028efd6027dfc5014bec60138cb50123663", // 1
    "677987dfeeb5aeeed68dfee86afef937deea14bedb018eeb006eeb107eea106dfb237eeb256dea257866",               // 1
    "125bec46adffc7aefffc97adffc5017efc4007dfc4016dfd6004dfd5004efe3004dfd5005cfd6015dfd7004cee80037aa5", // 1
    "036cd77bdee9deffe99bffea03bffa039efa029eea129ffc008fec108efb107efb016eec116ffd115aba",               // 1
    "49deffa48deddfea8ee86efc8ee87efe69a69eec2114beea1028dfd7114cffb2119efd5026cfe92049dec5107dffeddc6dfffffe"
    "59aaabba", // 2
    "259defd7269ddbced56afc7add75bfc7cfe749b78cff510006cfd41026bec93433cffc73310aeeb71449dda52076dfea53178efe"
    "dba629fedfffa46899baa9", // 2
    "7acedca857dffeddb7aed98bc978ca76ad964468add751028efc631028eea520149dc621238bcb622459bcb62167acb85328acfe"
    "c7325cefffc94279aba975", // 2
    "679abb854adfc88ab9bcdcaacc99999acee95347aefe92015aefd80147adeb6028baee9326bbacb7237bbbb95267abba85379cdd"
    "ca875ceeedcb9279aaaa98", // 2
    "36cdffec6259efddefa579eea7dfd767ddb5efd7513347dfc54103aefe931003aeefc6012137dfea05ddb4cffb07eec6aefc06de"
    "c79efa54dfebbed9819eeffec56106abba51", // 3
    "5bfeeec735cfedeed85dfebdeeb28a95beea14345bfd81238defd61247bdfe8013258ffc3aff47efd6cfe86cfe6bfea7bee38eed"
    "acfc03cefeefa0059b9983", // 3
    "789cdfe9769da9cfa7bdfd9cfc779ee9bfe70047acef7206ddcde8415bccdd97568acdec88878ceed7bea3bffd6aec7afec69eeb"
    "afc847cecaf94247998652", // 3
    "5adfffe947ceecdfe86dfd8aeea3cdc6aeea13334bed83018efec54027dfed821125afec3ced67efd7cfe78ded8bfe88dfc7aefc"
    "9deb46dffefe82159bab81", // 3
    "115bdffd8029eeffb7028efffb503bedfed313accfec417daadfa428d98efc44bd97efd67fea7efe69deeeeefd8bddddeec25659"
    "ded800106ffd6000357994", // 4
    "469acdc8459bdffb248bcffc117bbffd215bbefd469bbced69ddbbdd7adecbde7addceea59ccbefa68cdcdfd57abbefd13776dea"
    "00332884", // 4
    "adeeeeea2adfeccd83aeea555319eeb7a751aeffeefd58ceeddfe959c96afea110129feb49a728fea5aca6aeea6cfe89efb3beeb"
    "bfea18effefc40058aba51", // 5
    "79aabcb8758dfd99a8547ceb5498746bec64ab855adca7bb854bfeefffeb55666affc7322314ca9547aa54998547ab88dfd666ab"
    "98adb588cecaaba65aefebaba737aba98886", // 5
    "38dffefe9249efeddc9368eea4444168eec6884158efedfec568efecdfe865aa97aeea7120028eeb95aaa1affc77dfd59deb66ce"
    "c67deb64cfecbeea205eefefd700058ac962", // 5
    "7deeeeb431adeddee611cec7aee921ffd5688300efe9ab8310cffcedc820cfecceeb40ded87dfc20dde96dec01ccd77dfc40beda"
    "9dfc517cecceeb414adefdc9201799bc9400", // 6
    "258bdeec8248dfffffe858decabcb759fe96675336efdbbb7226cedeffe825dfdadfe945dfb69fea46efc37efc78dfc57dfc77cf"
    "d88deb64bfecaeea316cedced800148aaa62", // 6
    "77999bcda67cfdaaefc78afeb9cfd77aefb9bfe769efc9aee778deca9cd887ceca9ac993aecaa9ca76dfa9bca779dfa69dc7aadf"
    "c78dea9adfdaaeeb669ba99cc82246667984", // 6
    "8aa98898886cfd9beb866bedaada665beda9a8326aecaa97308adbabdda79acb9adeb89acb8aefd99bdb89cfd99bcc97bec78ade"
    "cadfc779cfedeeb7459cecee853234579a42", // 6
    "328bbcdb7457dedceec669ffb6bec84bfea478425bfeb9aa4289decdffc889dfc9cfea7aefc59eea7affc29df9dcefb59df9dcdf"
    "c78dfb89cefcbfeb637dffcec771159b9873",                                                               // 6
    "dfedeb4bddeec5669efd5116ffc4007efc4028dfc5028eeb4139eea315eff9144cfc5276cfc5148eeb5118efb20168a730", // 7
    "aedefd49ccdefa458cfea0019fe8002afd7003aee7004bfc6015dfb2007ef90127df92229ee8224afd7106efb50027a830", // 7
    "beffecb9deeefd589befb0128fe8003bfc4116cfc5127dfb503aeeb314cefa335ade7224aed7236bfc403aefb103699610", // 7
    "ccbdd94cefffc5559cec6204aed6206dfd624aee9313aee92029fe8104cfe7027dfc5126ceb4026cea4017ee92004a8510", // 7
    "039cefeb6137decdffc558fea8cec648ffb5bfd637dfd8efd623aeeefe8215adeeeda518dfd8ceea08ffc5aefa27dfb59df927df"
    "c67de955cfdbcfe8528fefefc62116abb962", // 8
    "14adeffd8327dfdcefc548efc9dfd747dfd6bfe635cebaefd4447bdeeda3649deffec574ceb9ceea77ffd29ffb77dfc68efc78df"
    "c78dfb54cfebaeea217eeeefe70028abbb72", // 8
    "14aeefeb3439eeccee964afd97dfc42afe95efd228dfb7eec216cedcee9216aeecee9349dec8efc44aff93dde74aef96cfe769ff"
    "a6bfe835efdacec601beeefe821038aaa820", // 8
    "26adfeeb46bdccdeb56bda8affb5bec79ffc5cdf9aeeb37becced836acdbee85bfea9dfd3cfe86def6aed55cfd69ef96bfd57efe"
    "cdfb23bfeeeea1048b9873", // 8
    "369baabca849dcbacec549cdbacec649ddbadeb638ddbadea637cdbadfa526bdb9cfb425aec8afc3359ec7afe347dfb8aed547be"
    "dabee7159ceedfe9036acfdee800269b9884", // 8
    "6999acdb67deb9dfd86bfc9cfd959fd9afe937ed99de925bca9bda249cb99ca016caa9cc359a9bcb86ad958ec68beb79eea8bdc9"
    "aeea58a989cb6257667973", // 8
    "6778aba7767cfecdedb96aed88cddc5ade75cedc49ddb9dfc948caaceff856cbadffe752acbcecb745efcb978a58cd85aeb679ce"
    "a7aed978cdb9bed9458988aca61256567862", // 8
    "15aeffea429ffdceea4bfe98cec7dfe65deb48de98dd956aefeed659dfeefea58dda9efd6bffa6dfd39efb7dfc47efb8bfc35dfd"
    "cdeb01aefffd90038aaa73", // 8
    "107deddd9446beedded555ceb7bee935efb57bc714efd9adc8129efeeea424beedefd866ddeaaffc79dce89ffd68ded68efb77cf"
    "daaefb539eecded9304bfffdc8001368bc82", // 8
    "7accbaaa748dfecbdeb59dec99cea49dec87de938ceca9de836bedbced836aedcdfd957bedaadda58cfd87bdb77cec66bdca6ceb"
    "77cdcb5bed98bca859ddb9bc8537acb89b63", // 8
    "36accbaaa626cfecbdf978dec88dd787cfc87ee656bfdaaed534aedcefd5349edbdfd767bfd88be827cfc66ceb05cea68edc24be"
    "c88cc9649dda9cc5726aca89b35125897682", // 8
    "15adeffb5218efddefc529fea6cfe81bfea3cfe82befa4bfe929eea6bfe828efc9bfea14cffdefea006abadffa0356529efa27be"
    "b58ef915cfeaafe8018effffc40127abba51", // 9
    "149defeb5229eeddefb428eea7bed717ff95bfd719efa6bfe728efb8bee928efc9cffb17dfd9cffb1378d8dffa1356627efa26bc"
    "a45dfb14bfebaee8005deeeec40149abba61", // 9
    "27ceefeb663afecceeb74afd87dfc64dfe76efc44dff86cfc56bec56cfc57bffc9cfd737dfebcfe6148baadff7478853bee569dd"
    "86bfd739ffdbdfb405dfffee910039bca730", // 9
    "25ceded937dfdbdfd67deb8afea6dfc69eeb6cfd58efb6dfc78dfb4bfd99dfc18eedcffd05ca9affc267627dfc39cc76dfc39efd"
    "beea06bdeeed9014798862", // 9
    "49ddefd828dfdcdfd59ffc6afe99efd38ffa8bfc6aefaaefb7aefa6ceebbee92adedefea18ed9cffa656635cfb89bb76ada7afeb"
    "adea48fffedd9326bcba53", // 9
    "36cfffea45beecdfe95bed99efc4dfe78efd5dfd78efd5cfd67ded5bffb9efd68efecffe428bb9eff555535cfe89dd86bfd69ffc"
    "9bec14defefea0049bba73", // 9
};
std::string hud(const Mat &gray, double &score) {
    Mat sheared, line;
    warpAffine(gray, sheared, Matx23d(1, .22, -.11 * gray.rows, 0, 1, 0), gray.size());
    int top = -1, bottom = 0;
    for (int y = 0; y < gray.rows; y++)
        if (countNonZero(sheared.row(y) > 135) > gray.cols / 6) {
            if (top < 0)
                top = y;
            bottom = y + 1;
        }
    const int height = bottom - top;
    if (top < 0 || height < 8 || gray.cols > height * 14)
        return {};
    resize(sheared.rowRange(top, bottom), line, Size(cvRound(14. * gray.cols / height), 14));
    struct Path {
        double cost = 1e9;
        std::string text;
    };
    struct Variant {
        char label;
        int width;
        double penalty;
        std::vector<unsigned char> pixels;
    };
    static const auto variants = [] {
        std::vector<Variant> options;
        constexpr char labels[] = "/000000001111111111111222233334455566666777788888888888999999";
        static_assert(sizeof(labels) - 1 == sizeof(patterns) / sizeof(patterns[0]));
        for (int k = 0; labels[k]; k++) {
            const auto p = patterns[k];
            int width = int(std::strlen(p)) / 14;
            for (int d = -1; d <= 1; d++) {
                int n = width + d;
                Variant v{labels[k], n, .04 * std::abs(d), {}};
                for (int y = 0; y < 14; y++)
                    for (int i = 0; i < n; i++) {
                        char t = p[y * width + ((2 * i + 1) * width) / (2 * n)];
                        v.pixels.push_back(
                            static_cast<unsigned char>((t >= 'a' ? t - 'a' + 10 : t - '0') * 17));
                    }
                options.push_back(std::move(v));
            }
        }
        return options;
    }();
    std::vector<Path> dp(line.cols + 1);
    dp[0].cost = 0;
    for (int x = 0; x < line.cols; x++) {
        if (dp[x].cost >= 1e9)
            continue;
        const double blank = mean(line.col(x))[0] / 255;
        if ((blank < .37 || (x > line.cols - 9 && blank < .62)) &&
            dp[x].cost + blank * blank < dp[x + 1].cost)
            dp[x + 1] = {dp[x].cost + blank * blank, dp[x].text};
        for (const auto &glyph : variants) {
            const int n = glyph.width;
            if (x + n > line.cols)
                continue;
            constexpr double scale = 14. * 255 * 255;
            const double limit = (std::min(n * .077, dp[x + n].cost - dp[x].cost) - glyph.penalty) * scale;
            if (limit <= 0)
                continue;
            int squared = 0;
            for (int y = 0; y < 14 && squared < limit; y++) {
                const auto row = line.ptr<unsigned char>(y) + x;
                const auto target = glyph.pixels.data() + y * n;
                for (int i = 0; i < n; i++) {
                    int diff = target[i] - row[i];
                    squared += diff * diff;
                }
            }
            if (squared < limit)
                dp[x + n] = {dp[x].cost + squared / scale + glyph.penalty, dp[x].text + glyph.label};
        }
    }
    score = dp.back().cost / line.cols;
    return score < .042 ? dp.back().text : "";
}

// Generic high-contrast HUDs: segment separated glyphs and compare their
// normalized silhouettes to several font families and stroke widths.
Mat normalizeGlyph(const Mat &ink) {
    Mat result;
    resize(ink(boundingRect(ink)), result, Size(16, 24), 0, 0, INTER_AREA);
    return result;
}
struct Glyph {
    char ch;
    Mat mask;
    double aspect;
};
std::string generic(const Mat &mask, const std::string &separator) {
    static thread_local std::string alphabet;
    static thread_local std::vector<Glyph> refs;
    if (alphabet != "0123456789" + separator) {
        alphabet = "0123456789" + separator;
        refs.clear();
        for (char ch : alphabet)
            for (int font : {0, 1, 2, 3, 4, 5})
                for (int weight : {1, 3, 5}) {
                    Mat ink = Mat::zeros(90, 120, CV_8U);
                    putText(ink, std::string(1, ch), Point(12, 60), font, 1.7, Scalar(255), weight);
                    auto r = boundingRect(ink);
                    if (r.area())
                        refs.push_back({ch, normalizeGlyph(ink), double(r.width) / r.height});
                }
    }
    Rect roi = boundingRect(mask);
    if (roi.height < 7)
        return {};
    Mat line = mask(roi);
    std::string text;
    for (int x = 0; x < line.cols;) {
        if (!countNonZero(line.col(x))) {
            ++x;
            continue;
        }
        int l = x++;
        while (x < line.cols && countNonZero(line.col(x)))
            ++x;
        Mat part = line.colRange(l, x);
        Rect r = boundingRect(part);
        if (r.width * 2 > line.rows * 3 || text.size() >= 22)
            return {};
        Mat normed = normalizeGlyph(part);
        char best = 0;
        double score = .32;
        for (auto &ref : refs) {
            if (ref.ch >= '0' && ref.ch <= '9' && r.height < line.rows * .65)
                continue;
            double err = norm(normed, ref.mask, NORM_L1) / (255 * 384) +
                         .09 * std::abs(std::log((double(r.width) / r.height) / ref.aspect));
            if (err < score) {
                best = ref.ch;
                score = err;
            }
        }
        if (!best)
            return {};
        text += best;
    }
    return text;
}
} // namespace
extern "C" int read_numbers(const unsigned char *data, int w, int h, int stride, int channels, int style,
                            int cutoff, double scale, const char *sep, char *out) noexcept {
    try {
        if (w < 8 || h < 7 || w > 4096 || h > 512)
            return 0;
        cv::Mat pixels(h, w, CV_8UC(channels), const_cast<unsigned char *>(data), stride), gray;
        cv::cvtColor(pixels, gray, cv::COLOR_BGR2GRAY);
        std::string text;
        if (style == 2) {
            double score = 1;
            text = hud(gray, score);
            // Invert the preset's pixel rounding before comparing with the 1920-wide prototypes.
            if (scale > 0 && std::abs(scale - 1) > .001) {
                double dx = 250.5 * scale - std::round(250 * scale) - .5;
                double dy = 84.5 * scale - std::round(84 * scale) - .5;
                cv::Mat aligned;
                cv::warpAffine(gray, aligned, cv::Matx23d(scale, 0, dx, 0, scale, dy), cv::Size(100, 22),
                               cv::INTER_CUBIC | cv::WARP_INVERSE_MAP);
                double other = 1;
                auto result = hud(aligned, other);
                if (!result.empty() && other < score)
                    text = result;
            }
        } else {
            cv::Mat mask;
            cv::threshold(gray, mask, cutoff, 255,
                          (style ? cv::THRESH_BINARY_INV : cv::THRESH_BINARY) |
                              (cutoff ? 0 : cv::THRESH_OTSU));
            text = generic(mask, sep);
        }
        if (text.empty() || text.size() > 22)
            return 0;
        std::memcpy(out, text.data(), text.size());
        return int(text.size());
    } catch (...) {
        return 0;
    }
}
